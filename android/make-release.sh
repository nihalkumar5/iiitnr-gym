#!/usr/bin/env bash
# Builds the signed Android app. Run it yourself:   bash android/make-release.sh
#   android/out/iiitnr-gym.aab  -> upload this to Google Play
#   android/out/iiitnr-gym.apk  -> install this directly on a phone
# The signing key is made once and kept outside the project. Nothing secret is printed.
set -euo pipefail
cd "$(dirname "$0")"
KEY="${GYM_KEYSTORE:-$HOME/iiitnr-gym-upload-key.jks}"
LINKS="${GYM_LINKS:-../public/.well-known/assetlinks.json}"
export GYM_KEYSTORE="$KEY"

if [ -f "$KEY" ]; then
  read -r -s -p "Key ka password: " GYM_KEY_PASSWORD; echo
else
  echo "Pehli baar hai, to app ki key banegi: $KEY"
  echo "Password yaad rakhna. Key ya password kho gaya to app update karna mushkil hoga."
  while true; do
    read -r -s -p "Naya password (kam se kam 8 akshar, likhte waqt dikhega nahi): " GYM_KEY_PASSWORD; echo
    [ "${#GYM_KEY_PASSWORD}" -ge 8 ] || { echo "Chhota hai, 8 ya zyada rakho."; continue; }
    read -r -s -p "Wahi password dobara: " AGAIN; echo
    [ "$GYM_KEY_PASSWORD" = "$AGAIN" ] && break
    echo "Dono alag hain, phir se."
  done
  unset AGAIN
  export GYM_KEY_PASSWORD
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias gym -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass:env GYM_KEY_PASSWORD -dname "CN=IIIT-NR Gym" 2>/dev/null
  chmod 600 "$KEY"
fi
export GYM_KEY_PASSWORD
SHA=$(keytool -list -v -keystore "$KEY" -alias gym -storepass:env GYM_KEY_PASSWORD 2>/dev/null | awk '/SHA256:/{print $2; exit}') || true
[ -n "$SHA" ] || { echo "Password galat hai."; exit 1; }

# Build on the Mac's own disk: the external drive adds hidden files that break Android builds
WORK="${TMPDIR:-/tmp}/iiitnr-gym-android"
mkdir -p "$WORK" out
rsync -a --exclude '._*' --exclude build --exclude out --exclude .gradle ./ "$WORK/"
echo "sdk.dir=${ANDROID_HOME:-$HOME/Library/Android/sdk}" > "$WORK/local.properties"
GRADLE=$(ls -d "$HOME"/.gradle/wrapper/dists/gradle-8.14*/*/gradle-8.14*/bin/gradle 2>/dev/null | head -1)
[ -n "$GRADLE" ] || GRADLE=$(command -v gradle) || { echo "Gradle nahi mila. android/ folder Android Studio mein kholo."; exit 1; }
echo "App ban rahi hai, 1-2 minute..."
(cd "$WORK" && "$GRADLE" --no-daemon -q bundleRelease assembleRelease)
cp -X "$WORK/app/build/outputs/bundle/release/app-release.aab" out/iiitnr-gym.aab
cp -X "$WORK/app/build/outputs/apk/release/app-release.apk" out/iiitnr-gym.apk

# Tells Android this website and this app belong together (that hides the address bar)
mkdir -p "$(dirname "$LINKS")"
python3 - "$LINKS" "$SHA" <<'PY'
import json, os, sys
path, sha = sys.argv[1:]
prints = []
if os.path.exists(path):
    prints = json.load(open(path))[0]["target"]["sha256_cert_fingerprints"]
if sha not in prints:
    prints.append(sha)
json.dump([{"relation": ["delegate_permission/common.handle_all_urls"],
            "target": {"namespace": "android_app", "package_name": "com.iiitnr.gym",
                       "sha256_cert_fingerprints": prints}}], open(path, "w"), indent=2)
PY
echo
echo "Ho gaya:"
echo "  Play Store ke liye:  android/out/iiitnr-gym.aab"
echo "  Phone mein seedha:   android/out/iiitnr-gym.apk"
echo "Key ka backup kahin safe rakh lo: $KEY"
echo "Ab Claude ko bolo: app ban gayi, deploy kar."
