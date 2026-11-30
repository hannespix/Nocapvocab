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
adb shell settings put system haptic_feedback_enabled 1
adb shell settings put system haptic_feedback_intensity 2
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb logcat -b crash -c
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/.LearnActivity"

tap_control() {
    local label="$1" xml point
    for attempt in {1..8}; do
        xml=$(adb exec-out uiautomator dump /dev/tty 2>/dev/null || true)
        point=$(python -c '
import re, sys
name = re.escape(sys.argv[1])
tree = sys.stdin.read()
for match in re.finditer(r"<node\b[^>]*>", tree):
    tag = match.group()
    if re.search(r" (?:text|content-desc)=\"" + name + r"\"", tag):
        bounds = re.search(r"bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", tag)
        if bounds:
            x1,y1,x2,y2 = map(int,bounds.groups())
            print((x1+x2)//2,(y1+y2)//2)
            break
' "$label" <<< "$xml")
        if [ -n "$point" ]; then
            read -r x y <<< "$point"
            adb shell input tap "$x" "$y"
            return
        fi
    done
    echo "Did not find $label"
    printf '%s\n' "$xml" | cut -c1-2000
    return 1
}

wait_for_android_action() {
    local action="$1" activity_list
    for attempt in {1..8}; do
        activity_list=$(adb shell dumpsys activity activities)
        if grep -Fq "act=$action " <<< "$activity_list"; then
            echo "NoCapVocab opened $action."
            return
        fi
        sleep 1
    done
    echo "Android did not open $action."
    grep -E 'topResumedActivity|Intent \{' <<< "$activity_list" | head -20 || true
    return 1
}

tap_control 'Los geht’s'
echo 'NoCapVocab displayed and dismissed the first-run learning guide.'

for attempt in {1..8}; do
    ui=$(adb exec-out uiautomator dump /dev/tty 2>/dev/null || true)
    if grep -Fq 'Lernrunde einstellen' <<< "$ui" && grep -Fq "package=\"$app\"" <<< "$ui"; then
        crashes=$(adb logcat -b crash -d)
        if grep -Fq "Process: $app," <<< "$crashes"; then
            adb logcat -b crash -d -t 100
            exit 1
        fi
        echo 'NoCapVocab rendered the learning screen with Chrome and networking disabled.'
        tap_control 'Menü'
        tap_control 'Einstellungen'
        tap_control 'Sound &amp; Effekte'
        tap_control 'Konfetti testen'
        tap_control 'Weiter'
        vibrations=$(adb shell dumpsys vibrator_manager)
        if ! grep -F "$app" <<< "$vibrations" | grep -Eiq '\|[[:space:]]*finished[[:space:]]*\|.*usage: TOUCH'; then
            echo 'No completed reward vibration was recorded by Android.'
            grep -F "$app" <<< "$vibrations" || true
            exit 1
        fi
        echo 'Android registered the reward vibration with Chrome disabled.'
        tap_control 'Menü'
        tap_control 'Einstellungen'
        tap_control 'App-Berechtigungen'
        wait_for_android_action 'android.settings.APPLICATION_DETAILS_SETTINGS'
        adb shell input keyevent KEYCODE_BACK
        tap_control 'Menü'
        tap_control 'Einstellungen'
        tap_control 'Konto verbinden'
        for scan in {1..8}; do
            account_ui=$(adb exec-out uiautomator dump /dev/tty 2>/dev/null || true)
            if grep -Fq 'Gerätecode' <<< "$account_ui"; then
                adb shell pm list packages -d | grep -Fx 'package:com.android.chrome'
                echo 'NoCapVocab opened the device-code account form with Chrome disabled.'
                tap_control 'Schließen'
                tap_control 'Menü'
                tap_control 'Importieren'
                if adb shell cmd package resolve-activity --brief -a android.media.action.IMAGE_CAPTURE | grep -q '/'; then
                    tap_control 'Foto aufnehmen'
                    wait_for_android_action 'android.media.action.IMAGE_CAPTURE'
                    adb shell input keyevent KEYCODE_BACK
                fi
                tap_control 'Bild auswählen'
                wait_for_android_action 'android.provider.action.PICK_IMAGES'
                adb shell input keyevent KEYCODE_BACK
                tap_control 'Datei'
                tap_control 'Datei auswählen'
                wait_for_android_action 'android.intent.action.OPEN_DOCUMENT'
                exit 0
            fi
        done
        echo 'Could not find the device-code account form.'
        printf '%s\n' "$account_ui" | cut -c1-3500
        exit 1
    fi
    sleep 2
done
echo 'The offline learning screen did not become available.'
adb shell dumpsys window windows | grep -E 'mCurrentFocus|mFocusedApp' || true
adb logcat -b crash -d -t 100 || true
printf '%s\n' "$ui" | cut -c1-2500
exit 1
