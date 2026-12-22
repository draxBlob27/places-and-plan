#!/usr/bin/env bash
# Reproducible SDK bootstrap for the Debian 13 x86-64 Cloud image.
# Normal Android Studio installations can skip this script.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -sm)" != 'Linux x86_64' ]]; then
  echo "For other platforms use JDK 21 and Android SDK platform 35. See README.md." >&2
  exit 1
fi
root="$PWD/.cache/android-sdk"
mkdir -p "$root/downloads"
fetch_archive() {
  local name="$1" sha="$2" url="$3" path
  path="$root/downloads/$name"
  if [[ ! -e "$path" ]]; then
    curl -fLsS --retry 3 --connect-timeout 20 --max-time 300 --proto '=https' "$url" -o "$path.part"
    printf '%s  %s\n' "$sha" "$path.part" | sha256sum --check -
    mv "$path.part" "$path"
  else
    printf '%s  %s\n' "$sha" "$path" | sha256sum --check -
  fi
}
android_zip() {
  fetch_archive "$1" "$2" "https://dl.google.com/android/repository/$1"
  unzip -oq "$root/downloads/$1" -d "$root"
}
android_zip build-tools_r35_linux.zip bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88
android_zip platform-35_r02.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
android_zip platform-tools_r37.0.3-linux.zip 214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1
# Cloud has an OpenJDK 21 runtime but may lack the compiler.
compiler="${JAVA_HOME:-}/bin/javac"
if [[ ! -x "$compiler" ]]; then compiler="$(command -v javac || true)"; fi
if [[ -n "$compiler" && -x "$compiler" ]]; then
  java_home="$(dirname "$(dirname "$(readlink -f "$compiler")")")"
else
  jre=/usr/lib/jvm/java-21-openjdk-amd64
  if [[ ! -x "$jre/bin/java" ]]; then
    echo 'Install a JDK 21 and set JAVA_HOME.' >&2
    exit 1
  fi
  fetch_archive jdk.deb fc39e84c52e86abb9e335bdf7bcec37a5fafbcb2eb4aa4893bd5ceec7dc941d2 \
    'https://deb.debian.org/debian/pool/main/o/openjdk-21/openjdk-21-jdk-headless_21.0.13+9-1~deb13u2_amd64.deb'
  java_home="$root/java$jre"
  mkdir -p "$java_home"
  cp -a "$jre/." "$java_home/"
  dpkg-deb -x "$root/downloads/jdk.deb" "$root/java"
fi
{
  printf 'export JAVA_HOME=%q\n' "$java_home"
  printf 'export ANDROID_HOME=%q\n' "$root"
  echo 'export BUILD_TOOLS="$ANDROID_HOME/android-15"'
  echo 'export ANDROID_JAR="$ANDROID_HOME/android-35/android.jar"'
  echo 'export PATH="$JAVA_HOME/bin:$BUILD_TOOLS:$ANDROID_HOME/platform-tools:$PATH"'
} > "$root/env.sh"
source "$root/env.sh"
test -r "$ANDROID_JAR"
javac -version
aapt2 version
apksigner version
