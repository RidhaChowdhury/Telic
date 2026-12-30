#!/bin/bash
# cutting.sh <simulator>: the person of fresh.sh is a woman who has been losing weight for 14 days, on 1,800 kcal and 140 g protein.
# She burns about 2,290 kcal a day before training, so any number that starts with 1 is still a loss.
sub=$(cd "$(dirname "$0")/.." && pwd)
bash "$sub/settings/fresh.sh" "$1" || exit 1
. "$sub/lifter/log.sh"
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
start=$(node -p 'const d = new Date(); d.setDate(d.getDate() - 14); [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")') || exit 1
sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
BEGIN IMMEDIATE;
UPDATE records SET body = json_set(body, '$.sex', 'female', '$.goal', 'lose', '$.targetWeightKg', 70), edited_at = '$now' WHERE kind = 'profile';
INSERT INTO records (kind, id, day, body, edited_at) VALUES ('goal', 'walk-goal', '$start', '{"id":"walk-goal","direction":"lose",
  "startedOn":"$start","endedOn":null,"startWeightKg":77.84,"landKg":{"low":69,"high":71},"pace":{"low":0.4,"high":0.6},
  "watch":["weight"],"holds":true,"better":[]}', '$now');
INSERT INTO records (kind, id, day, body, edited_at) VALUES ('target', '$start', '$start', '{"from":"$start","kcal":1800,
  "proteinG":140,"carbsG":175,"fatG":60,"adjustKcal":0,"basis":{"sex":"female","restingKcal":1580}}', '$now');
COMMIT;
SQL
echo "She is losing weight since $start."
