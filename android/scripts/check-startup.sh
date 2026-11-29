#!/usr/bin/env bash
set -euo pipefail

app=de.pix.nocapvocab
browser=com.android.chrome
apk="${1:?Pass the path to the APK to test.}"

show_diagnostics() {
    adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true
    adb logcat -b crash -d -t 100 || true
    adb logcat -d -t 100 -s TWALauncherActivity NoCapVocabLauncher || true
}
trap show_diagnostics ERR

adb wait-for-device
adb shell pm path "$browser"
adb install -r "$apk"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard

# Skip Chrome's first-run flow on this disposable emulator.
adb shell am set-debug-app --persistent "$browser"
adb shell 'echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line'
adb shell am force-stop "$browser"
adb shell am force-stop "$app"
adb logcat -b crash -c

adb shell am start -W -n "$app/.MainActivity"

browser_in_foreground() {
    adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' | grep -F "$browser/"
}

# Allow enough time for the browser process to bind and become visible.
for attempt in {1..30}; do
    if browser_in_foreground; then
        break
    fi
    sleep 1
done
browser_in_foreground

# A TWA navigation can report an error after the native Activity has handed off.
sleep 8
browser_in_foreground
crashes=$(adb logcat -b crash -d)
if grep -Fq "Process: $app," <<< "$crashes" || grep -Fq "Process: $browser," <<< "$crashes"; then
    echo "Android startup crashed during browser handoff."
    show_diagnostics
    exit 1
fi
echo "Cold start reached Chrome and stayed open without a native crash."
