#!/bin/bash
# weights.sh <simulator>: prints every weight in Telic's log as it is stored, in kilograms, one on a line.
. "$(dirname "$0")/../lifter/log.sh"
[ "$shape" = records ] || { echo "::error::This log has no records." >&2; exit 1; }
sqlite3 -readonly -cmd '.timeout 10000' "$db" "
  SELECT kind || ' ' || id || ' ' || printf('%.9f', w) FROM (
    SELECT kind, id, json_extract(body, '\$.weightKg') AS w FROM records WHERE kind IN ('set', 'profile') AND deleted = 0
    UNION ALL
    SELECT kind, id, json_extract(body, '\$.value') FROM records WHERE kind = 'measure' AND deleted = 0
  ) WHERE w IS NOT NULL ORDER BY kind, id;"
