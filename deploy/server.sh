#!/usr/bin/env bash
# Puts the app on a Linux server of our own, beside whatever else runs there.
#
#   bash deploy/server.sh user@host            put the current main live
#   bash deploy/server.sh user@host rollback   go back to the one before
#
# It only touches ~/iiitnr-pass and the pm2 app "iiitnr-pass", on port 3100, reachable only
# from the server itself; nginx (deploy/nginx.conf) lets people in. No sudo is used.
# The settings live in ~/iiitnr-pass/.env, written on the server by hand, never by this script.
set -euo pipefail
cd "$(dirname "$0")/.."
TO="${1:?Kahan? Jaise: bash deploy/server.sh user@host}"
S=(ssh -o BatchMode=yes -o ConnectTimeout=10 "$TO")

if [ "${2:-}" = rollback ]; then
  REL=$("${S[@]}" 'cd ~/iiitnr-pass/releases && now=$(basename "$(readlink -f ../current)") && ls -1 | sort | awk -v n="$now" "\$0<n" | tail -1')
  [ -n "$REL" ] || { echo "Isse purana koi version nahi hai."; exit 1; }
else
  git fetch -q origin main
  REL="$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short origin/main)"
  "${S[@]}" 'test -f ~/iiitnr-pass/.env' || { echo "Server par ~/iiitnr-pass/.env nahi hai. Pehle use banao (deploy/env.example dekho)."; exit 1; }
  echo "Bhej raha hoon: $REL"
  git archive origin/main | "${S[@]}" "mkdir -p ~/iiitnr-pass/releases/$REL && tar -x -C ~/iiitnr-pass/releases/$REL"
fi

"${S[@]}" bash -s -- "$REL" <<'ON_SERVER'
set -euo pipefail
cd ~/iiitnr-pass
# Our own Node if the server's is older than 22, so theirs stays as it is
[ -x node/bin/node ] && export PATH="$PWD/node/bin:$PATH"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "Node 22 chahiye. ~/iiitnr-pass/node mein rakho, server ka Node mat badalna."; exit 1; }
new="releases/$1"
before=$(readlink current 2>/dev/null || true)
[ -d "$new/node_modules" ] || (cd "$new" && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
start() {
  ln -sfn "$1" current
  pm2 delete iiitnr-pass >/dev/null 2>&1 || true
  (set -a; . ./.env; set +a; NODE_ENV=production HOST=127.0.0.1 PORT="${PASS_PORT:-3100}" pm2 start "$PWD/$1/server.mjs" --name iiitnr-pass --interpreter "$(command -v node)" --cwd "$PWD/$1" --time >/dev/null)
}
port=$( . ./.env; echo "${PASS_PORT:-3100}")
healthy() { for _ in $(seq 15); do curl -fsS -m 3 "http://127.0.0.1:$port/api/status" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
start "$new"
if healthy; then
  pm2 save >/dev/null
  echo "Chal raha hai: $1"
  ls -1d releases/* | sort | head -n -4 | while read -r old; do [ "$old" = "$(readlink current)" ] || rm -rf -- "$old"; done
else
  pm2 logs iiitnr-pass --lines 20 --nostream || true
  if [ -n "$before" ] && [ "$before" != "$new" ]; then start "$before"; echo "Naya nahi chala, purana wapas laga diya: $before"; else echo "Naya nahi chala."; fi
  exit 1
fi
ON_SERVER
