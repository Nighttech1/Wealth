#!/usr/bin/env bash
set -euo pipefail
pkg=ru.nighttech.wealth.sms
apk=$(find android-sms/build/outputs/apk/debug -name '*.apk' -print -quit)
adb install "$apk"
adb shell am start -W -n "$pkg/.Home" | grep 'Status: ok'
# Exercise the ordinary Android runtime grant on an isolated, disposable emulator.
adb shell pm grant "$pkg" android.permission.READ_SMS
adb shell dumpsys package "$pkg" > /tmp/wealth-emulator-package
grep -F 'android.permission.READ_SMS: granted=true' /tmp/wealth-emulator-package
grep -F 'versionCode=10 ' /tmp/wealth-emulator-package
grep -F 'versionName=0.10' /tmp/wealth-emulator-package
adb shell uiautomator dump /sdcard/wealth-ui.xml
adb exec-out cat /sdcard/wealth-ui.xml | python3 -c '
import sys, xml.etree.ElementTree as ET
texts = [node.get("text", "") for node in ET.parse(sys.stdin.buffer).iter("node")]
assert any("имя отправителя или получателя" in text for text in texts), "SMS privacy disclosure missing"
'
adb shell pm revoke "$pkg" android.permission.READ_SMS
