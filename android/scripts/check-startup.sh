#!/usr/bin/env bash
set -euo pipefail

app=de.pix.nocapvocab
browser=com.android.chrome
apk="${1:?Pass the path to the APK to test.}"

show_diagnostics() {
    adb shell dumpsys window windows | grep -E 'mCurrentFocus|mFocusedApp' || true
    adb shell dumpsys activity activities | grep -Ei 'resumed|visibleRequested' | tail -40 || true
    adb logcat -b crash -d -t 100 || true
    adb logcat -d -s 'ActivityTaskManager:I' 'TwaLauncher:D' 'VocapybaraLauncher:D' | tail -65 || true
}

browser_in_foreground() {
    local window
    window=$(adb shell dumpsys window windows)
    if grep -F 'mCurrentFocus=' <<< "$window" | grep -F "$browser/"; then return 0; fi
    adb shell dumpsys activity activities | grep -Ei 'topResumedActivity|mResumedActivity' | grep -F "$browser/"
}

adb wait-for-device
adb shell pm path "$browser"
adb install -r "$apk"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am force-stop "$browser"
adb shell am force-stop "$app"
adb logcat -b crash -c
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/.MainActivity"

for attempt in {1..30}; do
    if browser_in_foreground; then
        break
    fi
    sleep 1
done

# A TWA navigation can report an error after the native Activity has handed off.
sleep 8
crashes=$(adb logcat -b crash -d)
if ! browser_in_foreground || grep -Fq "Process: $app," <<< "$crashes" || grep -Fq "Process: $browser," <<< "$crashes"; then
    echo "Cold start did not keep Chrome visible."
    show_diagnostics
    exit 1
fi
echo "Cold start reached Chrome and stayed open without a native crash."
