#!/bin/bash
# say-yes.sh <simulator>: makes the phone one that agreed to back up. Apple's sign-in cannot be finished
# on a simulator, so the answer is written into the closed app's log, as if it had been given on the screen.
here=$(dirname "$0")
xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
db="$data/Documents/SQLite/telic.db"
[ -f "$db" ] || { echo "::error::Telic has no log yet: $db"; exit 1; }

wording=$(sed -n "s/^export const BACKUP_WORDING = '\([^']*\)';$/\1/p" "$here/../../src/state/backup.ts")
[ -n "$wording" ] || { echo "::error::No BACKUP_WORDING found in src/state/backup.ts"; exit 1; }
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)

yes=""; waiting=""
for kind in training food recovery body; do
  yes="$yes,\"$kind\":{\"granted\":true,\"at\":\"$now\",\"wording\":\"$wording\"}"
  waiting="$waiting,\"$kind\":1"
done
ms="$(date +%s)000"
sqlite3 -bail -cmd '.timeout 10000' "$db" <<SQL || exit 1
BEGIN IMMEDIATE;
INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('consents', '{"v":{${yes#,}}}', $ms);
INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('consentOutbox', '{"v":{${waiting#,}}}', $ms);
COMMIT;
SQL
echo "This phone has agreed to back up, with the text of $wording."
