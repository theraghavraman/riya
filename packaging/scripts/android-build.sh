#!/bin/bash
# Wraps Riya (packaging/app, made by build-app.sh) in a Capacitor Android project and builds the APKs.
# Run from the packaging folder on Linux with Node 22 and Java 21.
#   dist-android/Riya-Chess-<version>-android.apk    the one to share (release, signed with your key)
#   dist-android/Riya-Chess-<version>-debug.apk      for the automated emulator check only
# With no signing key (ANDROID_KEYSTORE_BASE64 unset) only the debug APK is made.
set -eu
cd "$(dirname "$0")/.."
[ -f app/index.html ] || { echo 'packaging/app is missing: run scripts/build-app.sh first'; exit 1; }
# ImageMagick (convert, identify) makes the icons. Newer runner images don't have it, so install it when missing.
if ! command -v convert >/dev/null || ! command -v identify >/dev/null; then
  sudo apt-get update -qq >/dev/null && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq imagemagick >/dev/null
fi
command -v convert >/dev/null && command -v identify >/dev/null || { echo 'ImageMagick (convert, identify) is missing and could not be installed'; exit 1; }
npm install --no-save --no-package-lock @capacitor/core@8.6.0 @capacitor/cli@8.6.0 @capacitor/android@8.6.0 >/dev/null
version=$(node -p "require('./package.json').version")

# Capacitor sends every address without a file extension to the home page (index.html),
# which suits single-page apps. Riya has a real page in each folder (/play/bot/index.html),
# so open that page when it exists. Capacitor's Android code is compiled from node_modules.
server=node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/WebViewLocalServer.java
anchor='                String startPath = this.basePath + "/index.html";'
export ANCHOR="$anchor"
grep -qF "$anchor" "$server" || { echo "Capacitor changed: update the folder-page patch in android-build.sh"; exit 1; }
grep -q 'Riya: a folder address' "$server" || perl -0pi -e 's{^(\Q$ENV{ANCHOR}\E\n)}{$1                // Riya: a folder address such as /play/bot/ opens that folder\x27s own page.\n                String folderPage = this.basePath + (path.endsWith("/") ? path : path + "/") + "index.html";\n                try { (isAsset ? protocolHandler.openAsset(folderPage) : protocolHandler.openFile(folderPage)).close(); startPath = folderPage; } catch (IOException missing) { /* no page there: home page */ }\n}m' "$server"
grep -q 'String folderPage' "$server" || { echo 'folder-page patch did not apply'; exit 1; }

rm -rf android
npx cap add android
npx cap sync android

# The app's own icon and splash colour instead of Capacitor's.
res=android/app/src/main/res
rm -rf "$res/mipmap-anydpi-v26"
rm -f "$res"/mipmap-*/ic_launcher_foreground.png
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  dir="$res/mipmap-${pair%%:*}"; size=${pair##*:}
  convert build/icon.png -resize "${size}x${size}" "$dir/ic_launcher.png"
  cp "$dir/ic_launcher.png" "$dir/ic_launcher_round.png"
done
for file in "$res"/drawable*/splash.png; do
  [ -f "$file" ] || continue
  size=$(identify -format '%wx%h' "$file")
  short=$(identify -format '%[fx:min(w,h)/3]' "$file")
  convert -size "$size" xc:'#f5f1f7' \( build/icon.png -resize "${short}x${short}" \) -gravity center -composite "$file"
done

gradle=android/app/build.gradle
code=$(echo "$version" | awk -F. '{ print $1 * 10000 + $2 * 100 + $3 }')
sed -i "s/versionName \"[^\"]*\"/versionName \"$version\"/; s/versionCode [0-9]*/versionCode $code/" "$gradle"

mkdir -p dist-android
if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  # Every update must be signed with the same key, or phones refuse to install it over the old one.
  echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > android/release.p12
  cat >> "$gradle" <<'EOF'

android {
    signingConfigs {
        riya {
            storeFile file('../release.p12')
            storeType 'pkcs12'
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: 'riya'
            keyPassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
        }
    }
    buildTypes { release { signingConfig signingConfigs.riya } }
}
EOF
  (cd android && ./gradlew --no-daemon assembleDebug assembleRelease)
  cp android/app/build/outputs/apk/release/app-release.apk "dist-android/Riya-Chess-$version-android.apk"
  rm -f android/release.p12
else
  echo 'No ANDROID_KEYSTORE_BASE64: building the debug APK only (see README, "Signing key").'
  (cd android && ./gradlew --no-daemon assembleDebug)
fi
cp android/app/build/outputs/apk/debug/app-debug.apk "dist-android/Riya-Chess-$version-debug.apk"
ls -la dist-android
