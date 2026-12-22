#!/bin/bash
# Builds the Android app with Ubuntu's Android tools:
#   apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Usage: android/build.sh <https address of the game> <version code> <version name> <keystore> <output.apk>
# The keystore is made on the first run. Keep it: an update installs over the old app only when it is signed with the same key.
# It must stay out of the repository.
set -euo pipefail
unset JAVA_TOOL_OPTIONS
SRC="$(cd "$(dirname "$0")" && pwd)"; URL="$1"; VC="$2"; VN="$3"; KS="$4"; APK="$5"
[[ "$URL" =~ ^https://[a-z0-9.-]+/?$ ]] || { echo "need an https address"; exit 1; }
SDK=/usr/lib/android-sdk; JAR=$SDK/platforms/android-23/android.jar; BT=$SDK/build-tools/debian; OUT="$(mktemp -d)"
mkdir -p "$OUT/classes" "$OUT/gen/com/lior/casino81"
echo "package com.lior.casino81; final class BuildUrl { static final String URL = \"$URL\"; }" > "$OUT/gen/com/lior/casino81/BuildUrl.java"
"$BT/aapt2" compile --dir "$SRC/res" -o "$OUT/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "$SRC/AndroidManifest.xml" --min-sdk-version 24 --target-sdk-version 34 --version-code "$VC" --version-name "$VN" --java "$OUT/gen" -o "$OUT/base.apk" "$OUT/res.zip"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d "$OUT/classes" $(find "$SRC/java" "$OUT/gen" -name '*.java')
"$BT/dx" --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && zip -q -j base.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
if [ ! -f "$KS" ]; then mkdir -p "$(dirname "$KS")"; keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias casino81 -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Casino 81" >/dev/null 2>&1; fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --v1-signing-enabled true --v2-signing-enabled true --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify --verbose "$APK" | head -3; "$BT/aapt" dump badging "$APK" | head -4; ls -la "$APK"
