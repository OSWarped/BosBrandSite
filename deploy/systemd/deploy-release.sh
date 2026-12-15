#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root from the repository: sudo deploy/systemd/deploy-release.sh --apply" >&2
  exit 1
fi
if [[ ${1:-} != "--apply" ]]; then
  echo "Dry run only; pass --apply to build and activate the current main commit." >&2
  exit 0
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repository_root=$(cd -- "$script_dir/../.." && pwd)
service_root=/srv/bosbrand
releases_dir=$service_root/releases
active_link=$service_root/app
environment_file=/etc/bosbrand/environment
service_name=bos-brand-site.service
health_url=http://192.168.20.68:3010/api/health
node_bin=/opt/bosbrand/node/bin

[[ -f $environment_file ]] || { echo "Missing $environment_file; run install-host.sh first." >&2; exit 1; }
[[ $("$node_bin/node" --version 2>/dev/null) == v24.* ]] || { echo "Bo's Node 24 is missing at $node_bin; run install-host.sh --apply." >&2; exit 1; }
[[ $(git -C "$repository_root" branch --show-current) == main ]] || { echo "Deployments must come from main." >&2; exit 1; }
[[ -z $(git -C "$repository_root" status --porcelain) ]] || { echo "Refusing a dirty checkout." >&2; exit 1; }

commit=$(git -C "$repository_root" rev-parse HEAD)
short_commit=${commit:0:12}
release=$releases_dir/$short_commit
previous=$(readlink -f "$active_link" 2>/dev/null || true)

if [[ -e $release ]]; then
  echo "Release already exists: $release" >&2
  exit 1
fi

install -d -o bosbrand -g bosbrand -m 0750 "$release"
git -C "$repository_root" archive --format=tar "$commit" | tar -x -C "$release"
chown -R bosbrand:bosbrand "$release"

cleanup_failed_release() {
  if [[ -n ${release:-} && -d $release && $(readlink -f "$active_link" 2>/dev/null || true) != "$release" ]]; then
    rm -rf --one-file-system "$release"
  fi
}
trap cleanup_failed_release EXIT

runuser -u bosbrand -- bash -c '
  set -euo pipefail
  # Bo'\''s own Node 24 and its npm, never the system Node.
  export PATH="$2:$PATH" NPM_CONFIG_CACHE=/srv/bosbrand/.npm
  cd "$1"
  npm ci --no-audit --no-fund
  # Lint, typecheck and unit tests check the code, so they run without this
  # server'\''s settings: a setting that is right for the live site (such as
  # FEATURE_ADMIN=true) can break a test that builds its own environment.
  # The settings are loaded next, and the build refuses invalid ones.
  env -i HOME=/srv/bosbrand PATH="$PATH" NPM_CONFIG_CACHE="$NPM_CONFIG_CACHE" NEXT_TELEMETRY_DISABLED=1 npm run check
  set -a
  source /etc/bosbrand/environment
  set +a
  # Migrations only add, so the release still running (and any rollback
  # target) keeps working with the migrated database.
  if [[ -n ${DATABASE_PATH:-} ]]; then
    npm run db:migrate
  fi
  npm run build
  # Next.js may save regenerated responses here; the service needs it to exist.
  mkdir -p .next/server/route-cache
' bash "$release" "$node_bin"

ln -sfn "$release" "$active_link.new"
mv -Tf "$active_link.new" "$active_link"

if systemctl is-enabled "$service_name" >/dev/null 2>&1; then
  systemctl restart "$service_name"
else
  systemctl enable --now "$service_name"
fi

healthy=false
for _ in $(seq 1 20); do
  if curl --fail --silent --show-error --max-time 2 "$health_url" | grep -q '"status":"ok"'; then
    healthy=true
    break
  fi
  sleep 1
done

if [[ $healthy != true ]]; then
  echo "Health check failed; restoring the previous release." >&2
  if [[ -n $previous && -d $previous ]]; then
    ln -sfn "$previous" "$active_link.rollback"
    mv -Tf "$active_link.rollback" "$active_link"
    systemctl restart "$service_name"
  else
    systemctl disable --now "$service_name" || true
    rm -f "$active_link"
  fi
  exit 1
fi

trap - EXIT
echo "Activated $short_commit; health check passed at $health_url."
