#!/bin/bash
# flow.sh <seconds> <maestro arguments>: runs Maestro with a time limit (macOS has no `timeout`).
# Maestro sometimes loses the simulator and hangs, once for 50 minutes; then it is stopped and the
# flow started once more. Flows clean up after an earlier try. A flow that fails is not run again.
limit=$1; shift
run() {
  frozen=$(mktemp -u)
  maestro "$@" &
  local pid=$!
  (
    for ((i = 0; i < limit; i++)); do sleep 1; kill -0 "$pid" 2>/dev/null || exit 0; done
    touch "$frozen"; kill "$pid" 2>/dev/null; sleep 5; kill -9 "$pid" 2>/dev/null
  ) &
  wait "$pid"
}
run "$@"; code=$?
if [ -e "$frozen" ]; then
  rm -f "$frozen"
  echo "::warning::Maestro hung for $limit seconds. Trying once more."
  run "$@"; code=$?
  if [ -e "$frozen" ]; then rm -f "$frozen"; echo "::error::Maestro hung twice."; code=1; fi
fi
exit "$code"
