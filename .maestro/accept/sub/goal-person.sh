#!/bin/bash
# goal-person.sh <simulator> lb|kg|no-weight: Telic is set up by somebody made up who has no goal yet.
# A man of about 30, 177.8 cm, on his feet part of the day, 77.84 kg (171.6 lb), or with no weight known at all.
# He is written into the closed app's log, as scripts/ci/say-yes.sh does, because the screens that ask for these
# facts belong to other tasks. The shapes are Profile in src/contracts and `records` in docs/contracts/db/phone.
case "$2" in
  lb | kg) unit=$2; weight=77.84 ;;
  no-weight) unit=lb; weight=null ;;
  *) echo "::error::Say lb, kg or no-weight, not '$2'."; exit 1 ;;
esac
if [ -n "$TELIC_DB" ]; then
  db=$TELIC_DB # to try this script without a simulator
else
  xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
  data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
  case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
  db="$data/Documents/SQLite/telic.db"
fi
[ -f "$db" ] || { echo "::error::Telic has no log yet: $db"; exit 1; }

now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
born=$(($(date +%Y) - 30))
profile="{\"sex\":\"male\",\"birthYear\":$born,\"heightCm\":177.8,\"weightKg\":$weight,\"targetWeightKg\":null,\"goal\":\"maintain\",\"intensity\":\"steady\",\"focus\":\"general\",\"activity\":\"moderate\",\"weightUnit\":\"$unit\",\"workoutTime\":null,\"notificationsPerDay\":2,\"waterTargetMl\":2500,\"noLossTargets\":false}"

tables=$(sqlite3 "$db" "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'records';") || exit 1
if [ "$tables" = 1 ]; then
  # Nothing of an earlier goal, week, sport or weigh-in is left, so every flow starts from the same person.
  sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
BEGIN IMMEDIATE;
DELETE FROM records WHERE kind IN ('goal', 'target', 'week', 'sports', 'measure');
INSERT OR REPLACE INTO records (kind, id, body, edited_at) VALUES ('profile', 'profile', '$profile', '$now');
COMMIT;
SQL
else
  # The log as it was before the records table.
  sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('profile', '{"v":$profile}', $(date +%s)000);
SQL
fi
echo "Telic has a person with no goal: $2."
