#!/usr/bin/env bash
set -euo pipefail

app=de.pix.nocapvocab.lernen
apk="${1:?Pass the path to the APK to test.}"

adb wait-for-device
adb shell pm disable-user --user 0 com.android.chrome
adb shell pm list packages -d | grep -Fx 'package:com.android.chrome'
adb shell svc wifi disable
adb shell svc data disable
adb shell dumpsys webviewupdate
adb install -r "$apk"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb logcat -b crash -c
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/.LearnActivity"

for attempt in {1..8}; do
    ui=$(adb exec-out uiautomator dump /dev/tty 2>/dev/null || true)
    if grep -Fq 'Lernrunde einstellen' <<< "$ui"; then
        window=$(adb shell dumpsys window windows)
        grep -F 'mCurrentFocus=' <<< "$window" | grep -F "$app/"
        crashes=$(adb logcat -b crash -d)
        if grep -Fq "Process: $app," <<< "$crashes"; then
            adb logcat -b crash -d -t 100
            exit 1
        fi
        echo 'NoCapVocab rendered the learning screen with Chrome and networking disabled.'
        exit 0
    fi
    sleep 2
done
echo 'The offline learning screen did not become available.'
adb shell dumpsys window windows | grep -E 'mCurrentFocus|mFocusedApp' || true
adb logcat -b crash -d -t 100 || true
printf '%s\n' "$ui" | cut -c1-1500
exit 1
