#!/bin/bash
# seed.sh <simulator> <state>: Telic is used by somebody made up who trains in many ways. seed.mjs says which states there are.
# Written into the closed app's log, as scripts/ci/say-yes.sh does, because the screens for sports and for the plan belong to
# other tasks, and because nobody waits 20 minutes here. It takes away every other session and plan.
here=$(dirname "$0")
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
. "$here/log.sh"
lines=$(node "$here/seed.mjs" "$2") || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<< "$lines" || { echo "::error::The log has no place for $2."; exit 1; }
echo "Telic has the made-up person with many sports: $2."
