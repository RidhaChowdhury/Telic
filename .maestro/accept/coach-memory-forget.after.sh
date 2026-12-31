#!/bin/bash
# [COACH-021] After Forget everything the phone has no memory left, and not a word of one in any record.
here=$(cd "$(dirname "$0")" && pwd)
set -- "${UDID:-}"
. "$here/sub/lifter/log.sh"
left=$(ask "SELECT count(*) FROM records WHERE (kind = 'coach_memory' AND (deleted = 0 OR body IS NOT NULL))
  OR body LIKE '%Trains at %' OR body LIKE '%shoulder flares%' OR body LIKE '%kettlebell at home%';") || exit 1
[ "$left" = 0 ] || { echo "::error::$left records still have what was forgotten."; exit 1; }
echo "Nothing is remembered any more."
