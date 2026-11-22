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
adb shell pm revoke "$pkg" android.permission.READ_SMS
