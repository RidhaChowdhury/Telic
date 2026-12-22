#!/bin/bash
# empty-app.sh <simulator>: makes Telic start as if new, without reinstalling it. After a reinstall
# iOS can take minutes to clear the old copy's Apple Health permission, and then clears the new one.
xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
for folder in Documents Library tmp; do
  [ -d "$data/$folder" ] && find "$data/$folder" -mindepth 1 -delete
done
echo "Telic is empty."
