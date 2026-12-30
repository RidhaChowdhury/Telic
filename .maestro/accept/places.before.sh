#!/bin/bash
# Somebody whose plan says Upper today, with 205 lb on the bench last week, and no place yet.
here=$(dirname "$0")
bash "$here/sub/lifter/seed.sh" "${UDID:?}" training && bash "$here/sub/places/none.sh" "$UDID"
