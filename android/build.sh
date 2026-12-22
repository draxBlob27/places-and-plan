#!/usr/bin/env bash
# Build with the upstream Android SDK command-line tools and a JDK. No Gradle download.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${ANDROID_HOME:-}" && -f .cache/android-sdk/env.sh ]]; then
  source .cache/android-sdk/env.sh
fi
: "${ANDROID_HOME:=$HOME/Android/Sdk}"
tools="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
sdk="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
if [[ ! -f "$sdk" || ! -x "$tools/aapt2" ]]; then
  echo "Install Android platform 35 and build-tools 35.0.0. See README.md." >&2
  exit 1
fi
mkdir -p .cache out
work=$(mktemp -d .cache/android-XXXXXX)
trap 'rm -rf -- "$work"' EXIT
node tools/mobile.mjs "$work"
mkdir -p "$work/classes" "$work/res/drawable-nodpi"
cp web/images/icon512.png "$work/res/drawable-nodpi/raasta.png"
if [[ -n "${RAASTA_ROUTE_ORIGIN:-}" ]]; then
  sed 's|<!-- NETWORK_PERMISSION -->|<uses-permission android:name="android.permission.INTERNET" />|' android/AndroidManifest.xml > "$work/AndroidManifest.xml"
else
  cp android/AndroidManifest.xml "$work/AndroidManifest.xml"
fi
"$tools/aapt2" compile --dir "$work/res" -o "$work/res.zip"
"$tools/aapt2" link -I "$sdk" --manifest "$work/AndroidManifest.xml" -A "$work/assets" -o "$work/app.apk" "$work/res.zip"
javac --release 11 -classpath "$sdk" -d "$work/classes" android/*.java
"$tools/d8" --min-api 26 --lib "$sdk" --output "$work" "$work/classes"/in/raasta/roadguide/*.class
(cd "$work" && zip -q app.apk classes.dex)
"$tools/zipalign" -f -p 4 "$work/app.apk" "$work/aligned.apk"
if [[ -z "${RAASTA_KEYSTORE:-}" ]]; then
  # The machine-local sideload key is never in the APK, repository or output archive.
  umask 077
  signing="$HOME/.local/share/raasta"
  mkdir -p "$signing"
  RAASTA_KEYSTORE="$signing/sideload.p12"
  if [[ ! -e "$RAASTA_KEYSTORE" ]]; then
    openssl rand -hex 32 > "$signing/password"
    keytool -genkeypair -storetype PKCS12 -keystore "$RAASTA_KEYSTORE" -storepass:file "$signing/password" \
      -keyalg RSA -keysize 3072 -validity 10000 -alias raasta -dname 'CN=Raasta Sideload'
  fi
  password="file:$signing/password"
else
  : "${RAASTA_STORE_PASS:?Set RAASTA_STORE_PASS for the signing keystore}"
  password=env:RAASTA_STORE_PASS
fi
"$tools/apksigner" sign --ks "$RAASTA_KEYSTORE" --ks-pass "$password" --out out/Raasta.apk "$work/aligned.apk"
"$tools/zipalign" -c 4 out/Raasta.apk
"$tools/apksigner" verify --verbose --print-certs out/Raasta.apk
"$tools/aapt" dump badging out/Raasta.apk | grep -E "^(package:|application-label:|launchable-activity:|uses-permission:|sdkVersion:|targetSdkVersion:)"
