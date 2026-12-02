#!/usr/bin/env bash
# The end-to-end flows of .maestro/ (TR-76) on the emulator or the simulator CI has running (.github/workflows/e2e.yml).
#
#   scripts/e2e.sh android critical|all   installs android/app/build/outputs/apk/release/app-release.apk first
#   scripts/e2e.sh ios critical|all       on the simulator SIMULATOR_UDID names, where CI installed the app
#
# `critical` runs the three flows tagged critical (create, mark done, edit the past), `all` the ten. The screen is
# recorded while Maestro runs them. e2e-output/ then holds Maestro's JUnit report and its debug output (a screenshot of
# each failure, its log, the commands it ran) and, when a flow fails, the video of the screen and the device's log;
# the workflow keeps that folder as the job's artifacts on a failure. Every flow wipes the app's data: run it only on
# an emulator or a simulator.
set -uo pipefail

platform=${1:-}
which=${2:-}
out=e2e-output
usage() { echo "usage: scripts/e2e.sh android|ios critical|all" >&2; exit 2; }
case "$platform" in android | ios) ;; *) usage ;; esac
case "$which" in
  critical) tags=--include-tags=critical ;;
  all) tags= ;;
  *) usage ;;
esac
mkdir -p "$out"

case "$platform" in
  android)
    adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1
    device=
    # A launcher that stops answering while CI's emulator boots leaves "Pixel Launcher isn't responding" over the
    # screen, and Maestro then sees that dialog's window, never the app under it (the three critical flows of
    # 2026-12-02, each stopped at its start). From here on Android shows no such dialog, and one already up is closed.
    adb shell settings put global hide_error_dialogs 1 || true
    for _ in 1 2 3 4 5; do
      adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null 2>&1 || true
      sleep 2
      adb shell dumpsys window 2> /dev/null | grep -q 'Application Not Responding' || break
    done
    # Android's screenrecord stops after 3 minutes: one recording after another until the flows end.
    touch "$out/.recording"
    (
      i=0
      while [ -f "$out/.recording" ]; do
        adb shell screenrecord --time-limit 170 "/sdcard/e2e-$i.mp4" || break
        i=$((i + 1))
      done
    ) &
    recorder=$!
    ;;
  ios)
    if [ -z "${SIMULATOR_UDID:-}" ]; then echo "SIMULATOR_UDID names no simulator" >&2; exit 2; fi
    device="--device $SIMULATOR_UDID"
    xcrun simctl io "$SIMULATOR_UDID" recordVideo --codec=h264 --force "$out/screen.mp4" &
    recorder=$!
    ;;
esac

maestro --version
status=0
# $device and $tags are each a word, or nothing.
# shellcheck disable=SC2086
maestro $device test $tags --format junit --output "$out/report.xml" --debug-output "$out/maestro" .maestro || status=$?

if [ "$platform" = android ]; then
  rm -f "$out/.recording"
  for _ in 1 2 3 4 5; do
    adb shell pkill -INT screenrecord > /dev/null 2>&1 || true
    sleep 1
    kill -0 "$recorder" 2> /dev/null || break
  done
  wait "$recorder" 2> /dev/null || true
  if [ "$status" -ne 0 ]; then
    mkdir -p "$out/video"
    for f in $(adb shell 'ls /sdcard/e2e-*.mp4' 2> /dev/null | tr -d '\r'); do adb pull "$f" "$out/video/" || true; done
    adb logcat -d > "$out/logcat.txt" 2>&1 || true
  fi
  adb shell 'rm -f /sdcard/e2e-*.mp4' > /dev/null 2>&1 || true
else
  kill -INT "$recorder" 2> /dev/null || true
  wait "$recorder" 2> /dev/null || true
  if [ "$status" -ne 0 ]; then
    xcrun simctl spawn "$SIMULATOR_UDID" log show --last 30m --style compact --predicate 'process == "TraceRoutine"' > "$out/simulator.log" 2>&1 || true
  else
    rm -f "$out/screen.mp4"
  fi
fi
exit "$status"
