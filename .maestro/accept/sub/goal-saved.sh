#!/bin/bash
# goal-saved.sh <simulator> <what must hold, in words> <the same as SQL about `body`, a GoalRecord>
# The phone holds exactly one goal in force, and that goal is as said. The app saves a moment after a change, so this
# looks for up to 10 seconds.
if [ -n "$TELIC_DB" ]; then
  db=$TELIC_DB # to try this script without a simulator
else
  data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
  db="$data/Documents/SQLite/telic.db"
fi
[ -f "$db" ] || { echo "::error::Telic has no log: $db"; exit 1; }
ask() { sqlite3 -readonly -cmd '.timeout 10000' "$db" "$1"; }
open="kind = 'goal' AND deleted = 0 AND json_extract(body, '\$.endedOn') IS NULL"
for _ in 1 2 3 4 5; do
  count=$(ask "SELECT count(*) FROM records WHERE $open;") || exit 1
  good=$(ask "SELECT count(*) FROM records WHERE $open AND ($3);") || exit 1
  if [ "$count" = 1 ] && [ "$good" = 1 ]; then echo "One goal is saved: $2."; exit 0; fi
  sleep 2
done
echo "::error::Expected one goal in force, $2. Goals in force: $count, of them as expected: $good."
exit 1
