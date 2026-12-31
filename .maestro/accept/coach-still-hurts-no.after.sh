#!/bin/bash
# [COACH-005] After No, nothing hurts any more.
here=$(cd "$(dirname "$0")" && pwd)
set -- "${UDID:-}"
. "$here/sub/lifter/log.sh"
left=$(ask "SELECT count(*) FROM records WHERE kind = 'situation' AND deleted = 0 AND json_extract(body, '$.kind') = 'hurting'
  AND coalesce(json_extract(body, '$.until'), '9999') >= date('now', 'localtime', '-4 hours');") || exit 1
[ "$left" = 0 ] || { echo "::error::The shoulder is still out of the plan after No."; exit 1; }
echo "The shoulder is back."
