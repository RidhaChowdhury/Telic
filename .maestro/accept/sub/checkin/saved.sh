#!/bin/bash
# saved.sh <simulator> <what>: the log is as saved.mjs describes it under that name. The app saves a moment after a change, so
# this looks for up to 10 seconds. For `nothing` it looks only after the same time, when a late change would be there.
here=$(dirname "$0")
. "$here/log.sh"
[ "$2" = nothing ] && [ -z "$TELIC_DB" ] && sleep 5
for try in 1 2 3 4 5; do
  records=$(sqlite3 -readonly -cmd '.timeout 10000' "$db" "SELECT json_group_array(json_object('kind', kind, 'id', id, 'body', json(body)))
    FROM records WHERE deleted = 0 AND kind IN ('target', 'setting', 'planned', 'routine', 'change');") || exit 1
  said=$(node "$here/saved.mjs" "$2" <<< "$records") && { echo "The log is as expected: $2."; exit 0; }
  [ -n "$TELIC_DB" ] || sleep 2
done
echo "::error::$2: $said"
exit 1
