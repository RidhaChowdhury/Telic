#!/bin/bash
# ready.sh <simulator> <file>: a made-up file, from this folder, is the only one under On My iPhone in Files, and the number
# of workouts in Telic is written down for added.sh. The walk's other made-up files go away: each import flow puts its own.
# TELIC_FILES and TELIC_DB name another folder and another log, to try these scripts without a Mac.
here=$(dirname "$0")
folder=$TELIC_FILES
if [ -z "$folder" ]; then
  for d in "$HOME/Library/Developer/CoreSimulator/Devices/${1:?}/data/Containers/Shared/AppGroup"/*/; do
    id=$(/usr/libexec/PlistBuddy -c 'Print :MCMMetadataIdentifier' "$d.com.apple.mobile_container_manager.metadata.plist" 2>/dev/null)
    [ "$id" = group.com.apple.FileProvider.LocalStorage ] && folder="${d}File Provider Storage"
  done
fi
[ -n "$folder" ] || { echo "::error::Couldn't find the simulator's Files folder"; exit 1; }
mkdir -p "$folder" || exit 1
for old in macrofactor-sample bodyweight my-training; do rm -f "${folder:?}/$old.csv"; done
cp "$here/${2:?}" "$folder/" || exit 1
. "$here/workouts.sh"
count > "${TMPDIR:-/tmp}/telic-workouts-before" || exit 1
echo "$2 is in Files. Telic has $(cat "${TMPDIR:-/tmp}/telic-workouts-before") workouts."
