#!/bin/bash
# flow.sh <seconds> <maestro arguments>: runs Maestro with a time limit (macOS has no `timeout`).
# Maestro sometimes loses the simulator and hangs, once for 50 minutes; then it is stopped and the
# flow started once more. The same goes when Maestro's driver never starts on the simulator, which
# ends the run before the flow's first step. Flows clean up after an earlier try; one that
# can't names a command in BEFORE_RETRY. A flow that starts and fails is not run again.
# x.before.sh beside x.yml prepares the simulator before each try, and x.after.sh checks it once the
# flow passed. Either one failing fails the flow. They get the simulator in UDID.
limit=$1; shift
flow=""
for arg in "$@"; do
  case "$arg" in *.yml) [ -z "$flow" ] && [ -f "$arg" ] && flow=${arg%.yml} ;; esac
done
beside() {
  [ -n "$flow" ] && [ -f "$flow.$1.sh" ] || return 0
  echo "Running $flow.$1.sh"
  bash "$flow.$1.sh" || { echo "::error::$flow.$1.sh failed."; return 1; }
}
export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-240000}"
out=$(mktemp)
run() {
  frozen=$(mktemp -u)
  : > "$out"
  beside before || return 1
  maestro "$@" -e "HEALTH=${HEALTH:-required}" > >(tee "$out") 2>&1 &
  local pid=$!
  (
    for ((i = 0; i < limit; i++)); do sleep 1; kill -0 "$pid" 2>/dev/null || exit 0; done
    touch "$frozen"; kill "$pid" 2>/dev/null; sleep 5; kill -9 "$pid" 2>/dev/null
  ) &
  wait "$pid"; local code=$?
  sleep 1 # let tee finish writing
  return "$code"
}
run "$@"; code=$?
if [ -e "$frozen" ]; then
  rm -f "$frozen"
  echo "::warning::Maestro hung for $limit seconds. Trying once more."
  # The driver it left behind answers the next run without seeing the app.
  xcrun simctl terminate booted dev.mobile.maestro-driver-iosUITests.xctrunner 2>/dev/null
  [ -n "$BEFORE_RETRY" ] && $BEFORE_RETRY
  run "$@"; code=$?
  if [ -e "$frozen" ]; then rm -f "$frozen"; echo "::error::Maestro hung twice."; code=1; fi
elif [ "$code" -ne 0 ] && grep -q 'iOS driver not ready in time' "$out"; then
  echo "::warning::Maestro's driver did not start on the simulator. Trying once more."
  run "$@"; code=$?
  if [ -e "$frozen" ]; then rm -f "$frozen"; echo "::error::Maestro hung on the second try."; code=1; fi
fi
if [ "$code" -eq 0 ]; then beside after || code=1; fi
rm -f "$out"
exit "$code"
