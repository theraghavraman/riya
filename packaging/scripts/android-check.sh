#!/bin/bash
# Installs the debug APK on the emulator, opens Riya and runs android-check.mjs inside its web view.
# Run from the packaging folder, inside reactivecircus/android-emulator-runner.
set -u
package=io.github.theraghavraman.riya
# adb waits forever for a device that has gone away; never let it.
ADB=$(command -v adb)
adb() { timeout 60 "$ADB" "$@"; }
adb install -r dist-android/*-debug.apk || exit 1
adb logcat -c

launch() {
  adb shell am start -W -n "$package/.MainActivity" | tail -2
  sleep 10
  pid=$(adb shell pidof "$package" | tr -d '\r')
  echo "app process $pid"
  adb forward --remove-all
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid"
}

launch
adb exec-out screencap -p > check-android-launch.png
alive() { [ "$(timeout 10 "$ADB" get-state 2>/dev/null)" = device ] || { echo 'the emulator went offline'; return 1; }; }
timeout 600 node scripts/android-check.mjs full; full=$?
adb exec-out screencap -p > check-android-end.png
alive || exit 1
adb shell am force-stop "$package"; sleep 3
launch
timeout 120 node scripts/android-check.mjs saved; saved=$?
adb logcat -d | grep -E "AndroidRuntime|FATAL|chromium.*(Uncaught|Error)" | tail -30 | tee check-android-log.txt
[ "$full" = 0 ] && [ "$saved" = 0 ]
