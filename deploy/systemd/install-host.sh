#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root: sudo deploy/systemd/install-host.sh --apply" >&2
  exit 1
fi

if [[ ${1:-} != "--apply" ]]; then
  cat <<'EOF'
Dry run only; no files or services changed.

With --apply this script will:
  - create the locked bosbrand system account if missing;
  - create /srv/bosbrand/{releases,data,uploads,backups,.npm};
  - install the systemd unit;
  - install a safe environment template only when no environment file exists;
  - reload systemd, but not enable or start the service.
EOF
  exit 0
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repository_root=$(cd -- "$script_dir/../.." && pwd)
service_user=bosbrand
service_group=bosbrand
service_root=/srv/bosbrand
environment_dir=/etc/bosbrand
environment_file=$environment_dir/environment
unit_file=/etc/systemd/system/bos-brand-site.service

if ! getent group "$service_group" >/dev/null; then
  groupadd --system "$service_group"
fi
if ! id "$service_user" >/dev/null 2>&1; then
  useradd --system --gid "$service_group" --home-dir "$service_root" --shell /usr/sbin/nologin "$service_user"
fi

install -d -o "$service_user" -g "$service_group" -m 0750 \
  "$service_root" "$service_root/releases" "$service_root/data" \
  "$service_root/uploads" "$service_root/backups" "$service_root/.npm"
install -d -o root -g "$service_group" -m 0750 "$environment_dir"

if [[ ! -e $environment_file ]]; then
  install -o root -g "$service_group" -m 0640 \
    "$repository_root/deploy/environment.production.example" "$environment_file"
  echo "Installed safe defaults at $environment_file; review before the first deployment."
else
  echo "Preserved existing $environment_file."
fi

install -o root -g root -m 0644 "$repository_root/deploy/systemd/bos-brand-site.service" "$unit_file"
systemctl daemon-reload
systemd-analyze verify "$unit_file"

echo "Host directories and unit installed. The service was not enabled or started."
echo "Next: review $environment_file, then run deploy/systemd/deploy-release.sh --apply."
