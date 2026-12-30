#!/bin/bash
# fresh.sh <simulator>: Telic is used by somebody made up who uses pounds, lifts, has never changed a setting and has no goal.
# A man of about 30, 171.6 lb, with Upper today and done four times before (goal-person.sh and lifter/seed.mjs say more).
# TELIC_DB names another log, to try this without a Mac.
sub=$(cd "$(dirname "$0")/.." && pwd)
bash "$sub/goal-person.sh" "$1" lb || exit 1
bash "$sub/lifter/seed.sh" "$1" training || exit 1
. "$sub/lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no place for settings yet."; exit 1; }
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
day=$(date +%Y-%m-%d)
sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
BEGIN IMMEDIATE;
DELETE FROM records WHERE kind = 'setting';
INSERT OR REPLACE INTO records (kind, id, day, at, body, edited_at) VALUES ('measure', 'walk-weight', '$day', '$now',
  '{"id":"walk-weight","kind":"weight","day":"$day","at":"$now","value":77.84,"source":"typed"}', '$now');
COMMIT;
SQL
echo "No setting is changed."
