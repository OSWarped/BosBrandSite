#!/usr/bin/env bash
# Backs up Bo's database and uploads.
#
#   backup-data.sh <destination> [--keep N] [--require-mount]
#
# Run nightly as bosbrand by bos-brand-backup.timer, or by hand:
#   sudo -u bosbrand /srv/bosbrand/app/deploy/systemd/backup-data.sh /var/backups/bosbrand
#
# Each backup is a folder bosbrand-<UTC time> holding a consistent copy of the
# SQLite database (SQLite's online backup, safe while the site runs), the
# uploads as a .tar.gz and SHA256SUMS. It is written as <name>.partial and
# renamed only once complete and checked, so a half-written backup is never
# kept or restored. --keep N removes all but the newest N backups.
# --require-mount refuses to run unless the destination is a mounted drive
# (so a missing external drive can't fill the server's own disk).
set -euo pipefail

fail() {
  echo "backup-data: $*" >&2
  exit 1
}

destination=${1:-}
[[ -n $destination && $destination != --* ]] || fail "usage: backup-data.sh <destination> [--keep N] [--require-mount]"
shift
keep=0
require_mount=false
while (($#)); do
  case $1 in
    --keep) keep=${2:-}; shift 2 ;;
    --require-mount) require_mount=true; shift ;;
    *) fail "unknown option $1" ;;
  esac
done
[[ $keep =~ ^[0-9]+$ ]] || fail "--keep needs a number"

# BOSBRAND_ROOT is for testing the script outside the live paths.
service_root=${BOSBRAND_ROOT:-/srv/bosbrand}
data_dir=$service_root/data
uploads_dir=$service_root/uploads
database=$data_dir/bosbrand.sqlite

[[ -d $destination && -w $destination ]] || fail "destination must already exist and be writable: $destination"
case $(readlink -f "$destination") in
  "$(readlink -f "$service_root")" | "$(readlink -f "$service_root")"/*) fail "destination must be outside $service_root" ;;
esac
if $require_mount; then
  mountpoint -q "$destination" || fail "$destination is not a mounted drive; nothing was backed up"
fi

# Leftovers from an interrupted run are never valid backups.
find "$destination" -mindepth 1 -maxdepth 1 -type d -name 'bosbrand-*.partial' -exec rm -rf -- {} +

name=bosbrand-$(date -u +%Y%m%dT%H%M%SZ)
partial=$destination/$name.partial
install -d -m 0750 "$partial"

if [[ -f $database ]]; then
  command -v sqlite3 >/dev/null || fail "sqlite3 is required to back up the database"
  sqlite3 "$database" ".timeout 10000" ".backup '$partial/bosbrand.sqlite'"
  [[ $(sqlite3 "$partial/bosbrand.sqlite" "PRAGMA integrity_check") == ok ]] || fail "the copied database failed its integrity check"
fi
if [[ -d $uploads_dir ]]; then
  tar --create --gzip --file "$partial/uploads.tar.gz" --directory "$uploads_dir" .
fi
# Names relative to the backup folder, so `sha256sum --check SHA256SUMS` works
# from inside it wherever the backup is copied.
(cd "$partial" && sha256sum -- * > SHA256SUMS)
mv -T "$partial" "$destination/$name"
echo "Backup created: $destination/$name"

if ((keep > 0)); then
  mapfile -t old < <(find "$destination" -mindepth 1 -maxdepth 1 -type d -name 'bosbrand-*Z' -printf '%f\n' | sort | head -n -"$keep")
  for folder in "${old[@]}"; do
    rm -rf -- "${destination:?}/$folder"
    echo "Removed old backup: $folder"
  done
fi
