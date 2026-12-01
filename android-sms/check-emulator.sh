#!/usr/bin/env bash
set -euo pipefail
pkg=ru.nighttech.wealth.sms
apk=$(find android-sms/build/outputs/apk/debug -name '*.apk' -print -quit)
adb install "$apk"
adb shell am start -W -n "$pkg/.Home" | grep 'Status: ok'
# Verify the ordinary Android runtime grant on this disposable emulator.
adb shell pm grant "$pkg" android.permission.READ_SMS
adb shell dumpsys package "$pkg" > /tmp/wealth-emulator-package
grep -F 'android.permission.READ_SMS: granted=true' /tmp/wealth-emulator-package
grep -F 'versionCode=12 ' /tmp/wealth-emulator-package
grep -F 'versionName=0.12' /tmp/wealth-emulator-package
adb shell pm revoke "$pkg" android.permission.READ_SMS

# A local-only report in the existing preference format exercises an upgrade with long history.
# READ_SMS stays revoked throughout this fixture. No message or device token is transmitted.
adb shell am force-stop "$pkg"
adb shell run-as "$pkg" mkdir -p shared_prefs
python3 - <<'PY' | adb shell -T "run-as $pkg sh -c 'cat > shared_prefs/device.xml'"
from xml.etree import ElementTree as ET
prefs = ET.Element("map")
ET.SubElement(prefs, "string", name="token").text = "emulator-only"
rows = [f"01.12 {i//60:02}:{i%60:02} · ВТБ · принято сервером" for i in range(125)]
ET.SubElement(prefs, "string", name="day_report").text = "2026-12-01 · проверка входящих\n" + "\n".join(rows)
print(ET.tostring(prefs, encoding="unicode"))
PY
adb shell am start -W -n "$pkg/.Home" | grep 'Status: ok'
python3 - <<'PY'
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(["adb", *map(str,args)])
def screen():
    adb("shell", "uiautomator", "dump", "/sdcard/wealth-ui.xml")
    return list(ET.fromstring(adb("exec-out", "cat", "/sdcard/wealth-ui.xml")).iter("node"))
def by_text(nodes, text):
    return next(n for n in nodes if n.get("text") == text)
def bounds(node):
    return list(map(int,re.findall(r"\d+",node.get("bounds"))))
def tap(node):
    x1,y1,x2,y2 = bounds(node)
    adb("shell", "input", "tap", (x1+x2)//2, (y1+y2)//2)
def first_clock(nodes):
    return next(n.get("text") for n in nodes if n.get("resource-id","").endswith(":id/clock"))
nodes = screen()
dock = {t:bounds(by_text(nodes,t)) for t in ("Сегодня","Период","Ещё")}
first = first_clock(nodes)
x1,y1,x2,y2 = bounds(next(n for n in nodes if n.get("resource-id","").endswith(":id/report")))
adb("shell", "input", "swipe", (x1+x2)//2, y2-30, (x1+x2)//2, y1+30, 350)
nodes = screen()
assert first_clock(nodes) != first, "Report rows did not scroll"
assert {t:bounds(by_text(nodes,t)) for t in dock} == dock, "SMS actions moved with the report"
tap(by_text(nodes,"Период"))
# Material's calendar-mode DatePickerDialog uses its own date header on Android 13.
# Verify the calendar control plus its confirmation button after the window transition.
for attempt in range(4):
    picker = screen()
    calendar = any("DatePicker" in n.get("class","") or
                   "date_picker" in n.get("resource-id","") or
                   n.get("resource-id","").endswith(":id/datePicker") for n in picker)
    if calendar and any(n.get("resource-id") == "android:id/button1" for n in picker):
        break
    time.sleep(.2)
else:
    raise AssertionError("No date picker after tapping the pinned period action: " +
                         str([n.get("resource-id") for n in picker if n.get("resource-id")]))
adb("shell","input","keyevent","KEYCODE_BACK")
tap(by_text(screen(),"Ещё"))
tap(by_text(screen(),"Какие данные передаются"))
assert any("имя отправителя или получателя" in n.get("text","") for n in screen())
print("Android report scrolling, fixed controls, range picker and privacy disclosure verified")
PY
