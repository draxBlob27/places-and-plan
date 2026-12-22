#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${ANDROID_HOME:-}" && -f .cache/android-sdk/env.sh ]]; then
  source .cache/android-sdk/env.sh
fi
npm run data
work=$(mktemp -d .cache/android-XXXXXX)
trap 'rm -rf -- "$work"' EXIT
node tools/mobile.mjs "$work"
javac --release 11 -d "$work" android/Atlas.java android/Roads.java tests/AndroidRoutes.java
java -cp "$work" in.raasta.roadguide.AndroidRoutes "$work/assets"
