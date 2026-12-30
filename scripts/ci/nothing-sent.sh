#!/bin/bash
# nothing-sent.sh <simulator> never|yes: did this phone ever call Telic's server? Every call needs the token the
# server hands out on the first one, and the app keeps it, so the token is there or nothing was ever sent.
# "never" also wants something waiting to be sent: a phone with nothing to send proves nothing.
here=$(dirname "$0")
fail() { echo "::error::$1"; exit 1; }
case "$2" in never|yes) ;; *) fail "Say never or yes, not '$2'." ;; esac
data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac

# The name is read from the code, so a renamed token cannot pass as "never".
token=$(sed -n "s/^const TOKEN_KEY = '\([^']*\)';$/\1/p" "$here/../../src/data/api.ts")
[ -n "$token" ] || fail "No TOKEN_KEY found in src/data/api.ts"
store=$(find "$data/Library" "$data/Documents" -path '*/RCTAsyncLocalStorage_V1/manifest.json' 2>/dev/null | head -n 1)
[ -n "$store" ] || fail "The app's settings file was not found, so nothing can be said."

if grep -qF "\"$token\"" "$store"; then found=yes; else found=never; fi
[ "$found" = "$2" ] || fail "Expected this phone to have called the server: $2. Found: $found."

if [ "$2" = never ]; then
  waiting=$(sqlite3 -readonly -cmd '.timeout 10000' "$data/Documents/SQLite/telic.db" \
    "SELECT count(*) FROM kv, json_each(kv.value, '\$.v') WHERE kv.key = 'outbox';") || exit 1
  [ "${waiting:-0}" -gt 0 ] || fail "Nothing was waiting to be sent, so this proves nothing."
  echo "Nothing was sent. $waiting changes wait on the phone for a yes."
else
  echo "This phone has called the server."
fi
