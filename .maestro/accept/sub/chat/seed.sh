#!/bin/bash
# seed.sh <simulator> hurt|history: writes into the closed app's log what takes a week or 400 messages to get there.
# Everything is made up. The shapes are Situation and CoachMessage in src/contracts, the columns docs/SCHEMA.md, section 5.
# TELIC_DB names another log, to try this without a Mac.
sub=$(cd "$(dirname "$0")/.." && pwd)
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
. "$sub/lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no place for this yet."; exit 1; }
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
hurt() {
  # 7 days ago by the clock of this Mac, which the simulator has too. A day on Today begins at 4 in the morning.
  local day
  day=$(sqlite3 :memory: "SELECT date('now', 'localtime', '-4 hours', '-7 days');")
  cat <<SQL
DELETE FROM records WHERE kind = 'situation';
INSERT INTO records (kind, id, day, body, edited_at) VALUES ('situation', 'walk-hurts', '$day',
  json_object('id', 'walk-hurts', 'kind', 'hurting', 'from', '$day', 'until', NULL, 'detail', json_array('shoulder'), 'minutes', NULL), '$now');
SQL
}
history() {
  # The last of them is one hour old, and each is 12 hours after the one before. Only 2 and 398 are about sleep.
  cat <<SQL
DELETE FROM records WHERE kind = 'coach_message';
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 400),
  m AS (SELECT i, 'walk-m' || i AS id, strftime('%Y-%m-%dT%H:%M:%S.000Z', 'now', '-1 hours', ((i - 400) * 12) || ' hours') AS at,
    CASE i WHEN 2 THEN 'Does sleep count more than HRV?' WHEN 398 THEN 'Is one bad night of sleep a problem?'
      ELSE 'Climbing note ' || i END AS text FROM n)
INSERT INTO records (kind, id, at, body, edited_at) SELECT 'coach_message', id, at,
  json_object('id', id, 'at', at, 'turnId', 'walk-t' || ((i + 1) / 2), 'from', iif(i % 2, 'coach', 'you'), 'kind', 'text', 'text', text,
    'about', NULL, 'changeId', NULL, 'origin', iif(i % 2, NULL, 'typed'), 'tier', iif(i % 2, 'full', NULL), 'status', 'sent'), at FROM m;
SQL
}
case "$2" in hurt | history) ;; *) echo "::error::seed.sh knows hurt and history, not $2"; exit 1 ;; esac
{ echo 'BEGIN IMMEDIATE;'; "$2"; echo 'COMMIT;'; } | sqlite3 -bail -cmd '.timeout 10000' "$db" || exit 1
echo "The log has: $2."
