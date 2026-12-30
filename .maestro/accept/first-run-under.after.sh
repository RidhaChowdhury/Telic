#!/bin/bash
# [ONB-017] After somebody under 18 was stopped, the phone holds no birth date and no profile, and the app wrote no date to
# the logs. That nothing was sent is proven in tests/acceptance/onboarding/stopped.test.ts.
fail() { echo "::error::$1"; exit 1; }
xcrun simctl terminate "${UDID:?}" com.telic.ios 2>/dev/null
data=$(xcrun simctl get_app_container "$UDID" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) fail "Not an app folder: $data" ;; esac
year=$(($(date +%Y) - 17))

# The log: no table may hold that year, and the profile has no birth year at all.
db="$data/Documents/SQLite/telic.db"
if [ -f "$db" ]; then
  held=$(sqlite3 -readonly -cmd '.timeout 10000' "$db" .dump) || fail "The log could not be read."
  if grep -E "INSERT INTO" <<<"$held" | grep -qE "(^|[^0-9])$year([^0-9]|\$)|birthYear\"?: ?[1-9]"; then fail "The log holds something about this person."; fi
fi

# The small settings file and whatever it keeps beside it.
while IFS= read -r file; do
  if grep -qE "(^|[^0-9])$year([^0-9]|\$)|ageStop|under ?18" "$file"; then fail "$(basename "$file") holds something about this person."; fi
done < <(find "$data/Library" "$data/Documents" -path '*/RCTAsyncLocalStorage_V1/*' -type f 2>/dev/null)

# What the app wrote to the phone's log, with the date in any of the usual ways.
said=$(xcrun simctl spawn "$UDID" log show --last 5m --style compact --predicate 'process == "Telic"' 2>/dev/null)
[ -n "$said" ] || fail "The phone's log could not be read, so nothing can be said about it."
if grep -qE "$year-11-27|11/27/$year|27\.11\.$year|birthYear" <<<"$said"; then fail "The birth date is in the phone's log."; fi
echo "Nothing about this person is on the phone."
