#!/bin/bash
# seed.sh <simulator> <state>: Telic is used by somebody made up who lifts. seed.mjs says which states there are.
# Written into the closed app's log, as scripts/ci/say-yes.sh does, because a workout of last month cannot be done today,
# and because the screens for a plan and for what hurts belong to other tasks. It takes away every other workout and plan.
here=$(dirname "$0")
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
. "$here/log.sh"
if [ "$2" = hurting ] && [ "$shape" = kv ]; then echo "::error::This log has no place yet for what hurts."; exit 1; fi
lines=$(node "$here/seed.mjs" "$2" "$shape") || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<< "$lines" || exit 1
echo "Telic has the made-up lifter: $2."
