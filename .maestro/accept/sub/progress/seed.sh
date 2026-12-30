#!/bin/bash
# seed.sh <simulator> <state>: Telic is used by somebody made up, for 8 weeks. seed.mjs says which states there are.
# Written into the closed app's log, as scripts/ci/say-yes.sh does, because nobody can train or weigh in last month during a
# walk. It takes away every other session, plan, weight, goal and food.
here=$(dirname "$0")
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
. "$here/../sports/log.sh"
lines=$(node "$here/seed.mjs" "$2") || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<< "$lines" || { echo "::error::The log has no place for $2."; exit 1; }
echo "Telic has the made-up person with 8 weeks of progress: $2."
