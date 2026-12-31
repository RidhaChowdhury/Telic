#!/bin/bash
# seed.sh <simulator> <state>: Telic is used by somebody made up, on the day of a check-in. seed.mjs says which states there
# are. Written into the closed app's log, as scripts/ci/say-yes.sh does, because nobody can weigh in last month during a walk.
here=$(dirname "$0")
if [ -z "$TELIC_DB" ]; then
  # Telic's day turns at 4 AM, and the date at midnight. A flow that starts just before would see two days.
  minute=$((10#$(date +%H) * 60 + 10#$(date +%M)))
  if [ "$minute" -ge 1430 ]; then wait=$((1442 - minute))
  elif [ "$minute" -ge 230 ] && [ "$minute" -lt 241 ]; then wait=$((241 - minute))
  else wait=0; fi
  [ "$wait" -gt 0 ] && { echo "Waiting $wait minutes for the day to turn."; sleep $((wait * 60)); }
  xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
fi
. "$here/log.sh"
lines=$(node "$here/seed.mjs" "$2") || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<< "$lines" || { echo "::error::The log has no place for $2."; exit 1; }
echo "Telic has the made-up person on the day of a check-in: $2."
