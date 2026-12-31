#!/bin/bash
# [COACH-005] After Yes, the shoulder counts from today, for 7 more days.
here=$(cd "$(dirname "$0")" && pwd)
set -- "${UDID:-}"
. "$here/sub/lifter/log.sh"
out=$(ask "SELECT count(*) FROM records WHERE kind = 'situation' AND deleted = 0 AND json_extract(body, '$.kind') = 'hurting'
  AND json_extract(body, '$.detail[0]') = 'shoulder' AND json_extract(body, '$.from') = date('now', 'localtime', '-4 hours')
  AND coalesce(json_extract(body, '$.until'), '9999') >= date('now', 'localtime', '-4 hours', '+6 days');") || exit 1
[ "$out" = 1 ] || { echo "::error::After Yes, $out records keep the shoulder out for 7 more days, not 1."; exit 1; }
echo "The shoulder is out for 7 more days."
