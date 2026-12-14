#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root: sudo deploy/systemd/rollback-release.sh <release-id> --apply" >&2
  exit 1
fi

release_id=${1:-}
apply=${2:-}
releases_dir=/srv/bosbrand/releases
active_link=/srv/bosbrand/app
service_name=bos-brand-site.service
health_url=http://192.168.20.68:3010/api/health

if [[ -z $release_id || $release_id == */* || $apply != "--apply" ]]; then
  echo "Available releases:" >&2
  find "$releases_dir" -mindepth 1 -maxdepth 1 -type d -printf '  %f\n' 2>/dev/null | sort >&2 || true
  echo "Usage: sudo deploy/systemd/rollback-release.sh <release-id> --apply" >&2
  exit 1
fi

target=$releases_dir/$release_id
[[ -d $target && -f $target/package.json && -d $target/.next ]] || { echo "Not a built release: $target" >&2; exit 1; }

ln -sfn "$target" "$active_link.rollback"
mv -Tf "$active_link.rollback" "$active_link"
systemctl restart "$service_name"

for _ in $(seq 1 20); do
  if curl --fail --silent --show-error --max-time 2 "$health_url" | grep -q '"status":"ok"'; then
    echo "Rolled back to $release_id; health check passed."
    exit 0
  fi
  sleep 1
done

echo "Rollback target did not become healthy; inspect journalctl -u $service_name." >&2
exit 1
