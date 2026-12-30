#!/bin/bash
# added.sh <simulator> <n>: Telic has n workouts more than when ready.sh ran. The app saves a moment after a change, so a
# number that is still too low is looked at again for up to 10 seconds.
. "$(dirname "$0")/workouts.sh"
before=$(cat "${TMPDIR:-/tmp}/telic-workouts-before") || exit 1
for _ in 1 2 3 4 5; do
  now=$(count) || exit 1
  [ $((now - before)) -ge "${2:?}" ] && break
  sleep 2
done
[ $((now - before)) = "$2" ] || { echo "::error::Expected $2 more workouts than the $before from before. There are $now."; exit 1; }
echo "$2 workouts were added."
