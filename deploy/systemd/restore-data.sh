#!/usr/bin/env bash
# Restores Bo's database and uploads from a backup made by backup-data.sh.
#
#   restore-data.sh <backup-folder>            check the backup and describe the restore
#   sudo restore-data.sh <backup-folder> --apply
#
# Without --apply nothing changes: the backup's checksums and database are
# checked and the steps are listed. With --apply (as root) the site is stopped,
# the current data and uploads are moved aside (never deleted), the backup is
# put in place for bosbrand, the site is started and its health is checked.
set -euo pipefail

fail() {
  echo "restore-data: $*" >&2
  exit 1
}

backup=${1:-}
apply=${2:-}
[[ -n $backup && -d $backup ]] || fail "usage: restore-data.sh <backup-folder> [--apply]"
backup=$(readlink -f "$backup")
[[ $backup != *.partial ]] || fail "$backup is an incomplete backup"

# BOSBRAND_ROOT is for testing the script outside the live paths.
service_root=${BOSBRAND_ROOT:-/srv/bosbrand}
service_name=bos-brand-site.service
health_url=http://192.168.20.68:3010/api/health

# 1. Check the backup.
[[ -f $backup/SHA256SUMS ]] || fail "no SHA256SUMS in $backup"
(cd "$backup" && sha256sum --check --quiet SHA256SUMS) || fail "checksums don't match: the backup is damaged"
has_database=false
if [[ -f $backup/bosbrand.sqlite ]]; then
  [[ $(sqlite3 "$backup/bosbrand.sqlite" "PRAGMA integrity_check") == ok ]] || fail "the backup's database failed its integrity check"
  products=$(sqlite3 "$backup/bosbrand.sqlite" "SELECT COUNT(*) FROM products" 2>/dev/null || echo "no products table")
  version=$(sqlite3 "$backup/bosbrand.sqlite" "SELECT MAX(version) FROM schema_migrations" 2>/dev/null || echo "unknown")
  has_database=true
  echo "Backup checked: database OK (schema version $version, $products products)."
else
  echo "Backup checked: it has no database."
fi
has_uploads=false
[[ -f $backup/uploads.tar.gz ]] && has_uploads=true

stamp=$(date -u +%Y%m%dT%H%M%SZ)
if [[ $apply != "--apply" ]]; then
  cat <<EOF
Nothing changed. With --apply (as root) this would:
  - stop $service_name;
  - move $service_root/data to $service_root/data.before-restore-$stamp$($has_database || echo " (only if the backup has a database)")
  - move $service_root/uploads to $service_root/uploads.before-restore-$stamp$($has_uploads || echo " (only if the backup has uploads)")
  - put the backup's copies in place, owned by bosbrand;
  - start $service_name and check $health_url.
EOF
  exit 0
fi

[[ ${EUID} -eq 0 ]] || fail "--apply must run as root"

# 2. Restore.
systemctl stop "$service_name"
if $has_database; then
  mv -T "$service_root/data" "$service_root/data.before-restore-$stamp"
  install -d -o bosbrand -g bosbrand -m 0750 "$service_root/data"
  install -o bosbrand -g bosbrand -m 0644 "$backup/bosbrand.sqlite" "$service_root/data/bosbrand.sqlite"
fi
if $has_uploads; then
  mv -T "$service_root/uploads" "$service_root/uploads.before-restore-$stamp"
  install -d -o bosbrand -g bosbrand -m 0750 "$service_root/uploads"
  tar --extract --gzip --file "$backup/uploads.tar.gz" --directory "$service_root/uploads" --no-same-owner
  chown -R bosbrand:bosbrand "$service_root/uploads"
fi
systemctl start "$service_name"

# 3. Check.
for _ in $(seq 1 20); do
  if curl --fail --silent --max-time 2 "$health_url" | grep -q '"status":"ok"'; then
    echo "Restored from $backup; health check passed."
    echo "The previous data was kept as $service_root/*.before-restore-$stamp."
    exit 0
  fi
  sleep 1
done
fail "the site isn't healthy after the restore. The previous data is in $service_root/*.before-restore-$stamp; inspect journalctl -u $service_name"
