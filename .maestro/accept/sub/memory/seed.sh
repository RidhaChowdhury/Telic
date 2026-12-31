#!/bin/bash
# seed.sh <simulator>: the coach remembers three things about somebody made up, one of them under Older.
# Written into the closed app's log, as scripts/ci/say-yes.sh does, because only an answer of the coach makes a memory.
# The shape is CoachMemory in src/contracts. TELIC_DB names another log, to try this without a Mac.
sub=$(cd "$(dirname "$0")/.." && pwd)
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
. "$sub/lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no place for memories yet."; exit 1; }
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
row() {
  echo "INSERT INTO records (kind, id, at, body, edited_at) VALUES ('coach_memory', '$1', '$now', '{\"id\":\"$1\",\"kind\":\"$2\",\"text\":\"$3\",
    \"from\":\"said\",\"messageId\":null,\"createdAt\":\"$now\",\"lastUsedAt\":\"$5\",\"until\":null,\"status\":\"$4\",\"replaces\":null}', '$now');"
}
sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
BEGIN IMMEDIATE;
DELETE FROM records WHERE kind = 'coach_memory';
$(row walk-early fact 'Trains at 06:00, before work' live "$now")
$(row walk-shoulder constraint 'Left shoulder flares with heavy pressing' live "$now")
$(row walk-kettlebell fact 'Has one 16 kg kettlebell at home' older '2026-01-02T12:00:00.000Z')
COMMIT;
SQL
echo "The coach remembers three things."
