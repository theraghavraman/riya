#!/bin/bash
# Installs the debug APK on the emulator, opens Riya and runs app-check.mjs inside its web view.
# Run from the packaging folder, inside reactivecircus/android-emulator-runner.
set -u
package=io.github.theraghavraman.riya
adb install -r dist-android/*-debug.apk || exit 1
adb logcat -c
launch() { adb shell am start -W -n "$package/.MainActivity" | tail -2; sleep 10; }

launch
adb exec-out screencap -p > check-android-launch.png
node scripts/app-check.mjs https://localhost full "${PUZZLES:-100,000}"; full=$?
adb exec-out screencap -p > check-android-end.png
adb shell am force-stop "$package"; sleep 3
launch
node scripts/app-check.mjs https://localhost saved; saved=$?
adb logcat -d | grep -E "AndroidRuntime|FATAL|chromium.*(Uncaught|Error)" | tail -30 | tee check-android-log.txt
[ "$full" = 0 ] && [ "$saved" = 0 ]
