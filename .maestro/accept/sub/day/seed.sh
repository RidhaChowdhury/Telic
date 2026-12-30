#!/bin/bash
# seed.sh <simulator> <state>: Telic is used by somebody made up, on a day that seed.mjs describes. It takes away every other
# workout, plan, food, drink and place. Written into the closed app's log, as scripts/ci/say-yes.sh does, because nobody can
# train last month or open the app for 8 weeks during a walk. TELIC_DB=<file> tries it on a log without a simulator.
here=$(dirname "$0")
if [ -z "$TELIC_DB" ]; then
  # Telic's day turns at midnight and at 4 AM. A flow that starts just before would see two days.
  minute=$((10#$(date +%H) * 60 + 10#$(date +%M)))
  if [ "$minute" -ge 1430 ]; then wait=$((1458 - minute))
  elif [ "$minute" -lt 18 ]; then wait=$((18 - minute))
  elif [ "$minute" -ge 230 ] && [ "$minute" -lt 241 ]; then wait=$((241 - minute))
  else wait=0; fi
  [ "$wait" -gt 0 ] && { echo "Waiting $wait minutes for the day to turn."; sleep $((wait * 60)); }
  xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
  # In case a flow with dark or large text failed before it could put them back.
  xcrun simctl ui "$1" appearance light && xcrun simctl ui "$1" content_size large
fi
. "$here/../lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no place yet for a day on Today: there is no table called records."; exit 1; }
lines=$(node "$here/seed.mjs" "$2") || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<< "$lines" || { echo "::error::The log has no place for $2."; exit 1; }
echo "Telic has the made-up day: $2."
