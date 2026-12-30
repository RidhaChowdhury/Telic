#!/bin/bash
# notify-fresh.sh <simulator>: Telic is as it was before the first flow about notifications: set up, and nothing done.
# The first time it keeps a copy of what the app has stored. Every later time it puts that copy back, so a second flow, or a
# second try, starts from the same place. What iOS itself knows, such as whether it asked about notifications, stays.
# TELIC_DATA names another folder, to try this script without a Mac.
if [ -n "$TELIC_DATA" ]; then
  data=$TELIC_DATA
else
  xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
  data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
  case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
fi
[ -d "$data/Documents" ] && [ -d "$data/Library" ] || { echo "::error::Telic has stored nothing yet: $data"; exit 1; }
kept="${TMPDIR:-/tmp}/telic-before-notify-${1:?}"
if [ ! -f "$kept/complete" ]; then
  rm -rf "$kept"
  mkdir -p "$kept" && cp -pR "$data/Documents" "$data/Library" "$kept/" && touch "$kept/complete" || exit 1
  echo "Kept what Telic has stored."
  exit 0
fi
for folder in Documents Library; do
  find "$data/$folder" -mindepth 1 -delete && cp -pR "$kept/$folder/." "$data/$folder/" || exit 1
done
echo "Telic is as it was before the first flow about notifications."
