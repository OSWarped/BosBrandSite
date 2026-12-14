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
  - install Bo's own Node 24.14.0 under /opt/bosbrand (downloaded from
    nodejs.org and checked against a pinned SHA-256), unless already there.
    The system Node used by the other apps is not changed;
  - install the systemd unit;
  - create /var/backups/bosbrand and install the nightly backup timer
    (bos-brand-backup.timer, 03:30, keeps 30 backups) and switch it on;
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
backup_dir=/var/backups/bosbrand
backup_unit=/etc/systemd/system/bos-brand-backup.service
backup_timer=/etc/systemd/system/bos-brand-backup.timer

# Bo's runtime: Node 24 LTS, pinned. Checksums from
# https://nodejs.org/dist/v24.14.0/SHASUMS256.txt
node_version=24.14.0
node_root=/opt/bosbrand
case $(uname -m) in
  x86_64) node_arch=x64; node_sha256=41cd79bb7877c81605a9e68ec4c91547774f46a40c67a17e34d7179ef11729df ;;
  aarch64) node_arch=arm64; node_sha256=e7adfca03d9173276114a6f2219df1a7d25e1bfd6bbd771d3f839118a2053094 ;;
  *) echo "Unsupported architecture $(uname -m) for the pinned Node download." >&2; exit 1 ;;
esac
node_name=node-v$node_version-linux-$node_arch
node_dir=$node_root/$node_name

for tool in curl sha256sum tar xz; do
  command -v "$tool" >/dev/null || { echo "$tool is required (Debian: apt install curl xz-utils)." >&2; exit 1; }
done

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

install -d -o root -g root -m 0755 "$node_root"
if [[ ! -x $node_dir/bin/node ]]; then
  staging=$(mktemp -d "$node_root/.install.XXXXXX")
  trap 'rm -rf -- "$staging"' EXIT
  curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 \
    --output "$staging/$node_name.tar.xz" "https://nodejs.org/dist/v$node_version/$node_name.tar.xz"
  echo "$node_sha256  $staging/$node_name.tar.xz" | sha256sum --check --quiet || {
    echo "Checksum mismatch for $node_name.tar.xz; nothing installed." >&2
    exit 1
  }
  tar -xJf "$staging/$node_name.tar.xz" -C "$staging" --no-same-owner
  chown -R root:root "$staging/$node_name"
  mv -T "$staging/$node_name" "$node_dir"
  rm -rf -- "$staging"
  trap - EXIT
  echo "Installed Node $node_version at $node_dir."
else
  echo "Node $node_version already installed at $node_dir."
fi
# Root-owned, so the service account can't change its own runtime.
ln -sfn "$node_dir" "$node_root/node.new"
mv -Tf "$node_root/node.new" "$node_root/node"
"$node_root/node/bin/node" --version

if [[ ! -e $environment_file ]]; then
  install -o root -g "$service_group" -m 0640 \
    "$repository_root/deploy/environment.production.example" "$environment_file"
  echo "Installed safe defaults at $environment_file; review before the first deployment."
else
  echo "Preserved existing $environment_file."
fi

install -o root -g root -m 0644 "$repository_root/deploy/systemd/bos-brand-site.service" "$unit_file"

# Nightly backups. Interim destination on this disk, outside /srv/bosbrand.
install -d -o "$service_user" -g "$service_group" -m 0750 "$backup_dir"
install -o root -g root -m 0644 "$repository_root/deploy/systemd/bos-brand-backup.service" "$backup_unit"
install -o root -g root -m 0644 "$repository_root/deploy/systemd/bos-brand-backup.timer" "$backup_timer"

systemctl daemon-reload
systemd-analyze verify "$unit_file" "$backup_unit" "$backup_timer"
systemctl enable --now bos-brand-backup.timer

echo "Host directories and units installed. The site service was not enabled or started; the nightly backup timer is on."
echo "Next: review $environment_file, then run deploy/systemd/deploy-release.sh --apply."
