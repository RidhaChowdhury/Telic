#!/bin/bash
# none.sh <simulator>: Telic has no place, and iOS has not been asked for Location. TELIC_DB=<file> tries it on a log without a Mac.
here=$(dirname "$0")
[ -n "$TELIC_DB" ] || xcrun simctl terminate "$1" com.telic.ios 2> /dev/null
. "$here/../lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no room for places yet: there is no table called records."; exit 1; }
sqlite3 -bail -cmd '.timeout 10000' "$db" "BEGIN IMMEDIATE; DELETE FROM records WHERE kind = 'gym'; DELETE FROM pins; DELETE FROM place_choices; COMMIT;" || exit 1
[ -n "$TELIC_DB" ] || xcrun simctl privacy "$1" reset location com.telic.ios
