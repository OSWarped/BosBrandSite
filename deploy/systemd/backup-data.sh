#!/usr/bin/env bash
set -euo pipefail

destination=${1:-}
if [[ -z $destination ]]; then
  echo "Usage: backup-data.sh /mounted-or-remote-backup-directory" >&2
  exit 1
fi

service_root=/srv/bosbrand
data_dir=$service_root/data
uploads_dir=$service_root/uploads
database=$data_dir/bosbrand.sqlite
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_dir=$destination/bosbrand-$timestamp

[[ -d $destination && -w $destination ]] || { echo "Backup destination must already exist and be writable: $destination" >&2; exit 1; }
case $(readlink -f "$destination") in
  "$service_root"|"$service_root"/*) echo "Backup destination must be outside $service_root." >&2; exit 1 ;;
esac

install -d -m 0750 "$backup_dir"
if [[ -f $database ]]; then
  command -v sqlite3 >/dev/null || { echo "sqlite3 is required to back up the live database." >&2; exit 1; }
  sqlite3 "$database" ".timeout 10000" ".backup '$backup_dir/bosbrand.sqlite'"
fi
tar --create --gzip --file "$backup_dir/uploads.tar.gz" --directory "$uploads_dir" .
# Names relative to the backup folder, so `sha256sum --check SHA256SUMS` works
# from inside it wherever the backup is copied.
(cd "$backup_dir" && sha256sum -- * > SHA256SUMS)

echo "Backup created at $backup_dir. Copy it off-host if the destination is only a temporary mount."
