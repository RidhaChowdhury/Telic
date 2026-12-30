#!/bin/bash
# [SET-010] After Put back the stored settings have no rest after big lifts. A record that is marked as deleted is none.
set -- "${UDID:-}"
. "$(dirname "$0")/sub/lifter/log.sh"
left=$(ask "SELECT count(*) FROM records WHERE kind = 'setting' AND id = 'lift.rest.big' AND deleted = 0;") || exit 1
[ "$left" = 0 ] || { echo "::error::The setting lift.rest.big is still stored."; exit 1; }
echo "lift.rest.big is not stored any more."
