#!/usr/bin/env bash
# Puts the live site's secrets into Vercel (production) in one go.
# Run it yourself:   bash scripts/set-live-secrets.sh [path/to/key.json]
# Nothing secret is printed. The Firebase key file is deleted at the end if you say yes.
set -euo pipefail
cd "$(dirname "$0")/.."

add() { # name, value from stdin; replaces an existing value
  vercel env rm "$1" production -y >/dev/null 2>&1 || true
  vercel env add "$1" production >/dev/null
  echo "  ✓ $1"
}

# 1. Firebase service account key
KEY="${1:-$(ls -t "$HOME"/Downloads/iiitnr-gym-firebase-adminsdk-*.json 2>/dev/null | head -1 || true)}"
if [ -z "$KEY" ] || [ ! -f "$KEY" ]; then
  echo "Key file nahi mili. Firebase -> Service accounts -> Generate new private key, phir:"
  echo "  bash scripts/set-live-secrets.sh /path/to/key.json"
  exit 1
fi
PROJECT=$(node -e 'try{console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).project_id||"")}catch{console.log("")}' "$KEY")
if [ "$PROJECT" != "iiitnr-gym" ]; then
  echo "Ye key project '$PROJECT' ki hai, 'iiitnr-gym' ki nahi. Sahi file do."
  exit 1
fi
echo "Key mili: $(basename "$KEY")"
echo "Vercel mein daal raha hoon..."
add FIREBASE_SERVICE_ACCOUNT < "$KEY"

# 2. Session secret: random, nobody needs to know it
openssl rand -hex 32 | tr -d '\n' | add SESSION_SECRET

# 3. Admin PIN
while true; do
  read -r -s -p "Admin PIN (4-8 digits, screen pe nahi dikhega): " PIN; echo
  [[ "$PIN" =~ ^[0-9]{4,8}$ ]] && break
  echo "Sirf 4 se 8 digit."
done
printf '%s' "$PIN" | add ADMIN_PIN
unset PIN

# 4. Admin emails
read -r -p "Admin emails (comma se alag, jaise a@iiitnr.edu.in,b@gmail.com): " EMAILS
printf '%s' "$EMAILS" | add ADMIN_EMAILS

# 5. Firebase web API key (Project settings -> General -> IIIT-NR Gym web -> apiKey)
while true; do
  read -r -p "Firebase web apiKey (AIza... se shuru): " APIKEY
  [[ "$APIKEY" == AIza* ]] && break
  echo "Ye apiKey jaisa nahi lag raha. Firebase -> Project settings -> General -> SDK config se copy karo."
done
printf '%s' "$APIKEY" | add FIREBASE_API_KEY

echo
read -r -p "Sab Vercel mein chala gaya. Key file Downloads se delete kar doon? (y/n) " YES
if [ "$YES" = "y" ]; then rm -f "$KEY" && echo "  ✓ Key file delete ho gayi"; fi
echo "Ho gaya. Ab Claude ko bolo: deploy kar."
