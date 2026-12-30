#!/bin/bash
# Telic is used by somebody made up who climbs, bikes, lifts and does mobility, in that order, and wants to climb V5 in about
# four months. Nobody is signed in. sub/goal-person.sh says who he is, and the shapes are those of src/contracts.
# TELIC_DB names another log, to try this without a Mac.
here=$(cd "$(dirname "$0")" && pwd)
bash "$here/sub/goal-person.sh" "${UDID:-}" lb || exit 1
if [ -n "$TELIC_DB" ]; then
  db=$TELIC_DB
else
  db="$(xcrun simctl get_app_container "$UDID" com.telic.ios data)/Documents/SQLite/telic.db" || exit 1
fi
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
today=$(date +%Y-%m-%d)
by=$(node -p 'const d = new Date(); d.setDate(d.getDate() + 120); [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")') || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || { echo "::error::The log has no place for a goal and sports."; exit 1; }
BEGIN IMMEDIATE;
INSERT INTO records (kind, id, body, edited_at) VALUES ('sports', 'sports', '{"sports":[
  {"id":"climb","name":"Climbing","aim":{"kind":"grade","value":5,"unit":"V","by":"$by"},"fixedDays":[]},
  {"id":"bike","name":"Biking","aim":null,"fixedDays":[]},
  {"id":"lift","name":"Lifting","aim":null,"fixedDays":[]},
  {"id":"mobility","name":"Mobility","aim":null,"fixedDays":[]}]}', '$now');
INSERT INTO records (kind, id, day, body, edited_at) VALUES ('goal', 'walk-goal', '$today', '{"id":"walk-goal","direction":"maingain",
  "startedOn":"$today","endedOn":null,"startWeightKg":77.84,"landKg":null,"pace":{"low":2,"high":4},"watch":["strength"],"holds":false,
  "better":[{"sportId":"climb","text":"V5","by":"$by"}]}', '$now');
COMMIT;
SQL
echo "He climbs first, and wants V5 by $by."
