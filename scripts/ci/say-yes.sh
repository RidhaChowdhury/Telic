#!/bin/bash
# say-yes.sh <simulator>: makes the phone one that agreed to back up. Apple's sign-in cannot be finished
# on a simulator, so the answer is written into the closed app's log, as if it had been given on the screen.
# say-yes.sh <simulator> <test server>: signs the phone in, as somebody made up. Only somebody who signed in can back
# up. It needs the server, so it is a step of its own, after the part of the walk without one.
here=$(dirname "$0")
xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac

if [ -n "$2" ]; then
  fail() { echo "::error::$1"; exit 1; }
  case "$2" in https://telic-api-staging.*) ;; *) fail "Only the test server signs a phone in like this, not $2." ;; esac
  key=$(sed -n "s/^const TOKEN_KEY = '\([^']*\)';$/\1/p" "$here/../../src/data/api.ts")
  [ -n "$key" ] || fail "No TOKEN_KEY found in src/data/api.ts"
  store=$(find "$data/Library" "$data/Documents" -path '*/RCTAsyncLocalStorage_V1/manifest.json' 2>/dev/null | head -n 1)
  [ -n "$store" ] || fail "The app's settings file was not found."
  token=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get(sys.argv[2]) or "")' "$store" "$key") || exit 1
  if [ -z "$token" ]; then
    # The phone has not called the server yet, so it is made known here, as the app does it.
    token=$(curl -sS -f -m 20 -X POST "$2/v1/devices" | python3 -c 'import json, sys; print(json.load(sys.stdin)["token"])') ||
      fail "The test server did not register the phone."
    python3 - "$store" "$key" "$token" <<'PY' || exit 1
import json, os, sys
path, key, token = sys.argv[1:]
saved = json.load(open(path))
saved[key] = token
with open(path + '.new', 'w') as f:
    json.dump(saved, f)
os.replace(path + '.new', path)
PY
  fi
  curl -sS -f -m 20 -o /dev/null -X POST -H "Authorization: Bearer $token" "$2/walk/person" ||
    fail "The test server did not sign the phone in."
  echo "This phone is signed in as somebody made up."
  exit 0
fi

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
