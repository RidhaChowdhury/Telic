#!/bin/bash
# effort-kept.sh <simulator>: the set of 205 lb that was answered with 2 left is still stored as 2 reps left.
# The app saves a moment after a change, so this looks for up to 10 seconds.
. "$(dirname "$0")/log.sh"
if [ "$shape" = records ]; then
  sets="SELECT json_extract(t.body, '\$.rir') AS rir FROM records t JOIN records s ON s.kind = 'session' AND s.id = t.parent
        WHERE t.kind = 'set' AND t.deleted = 0 AND s.deleted = 0 AND s.id NOT LIKE 'walk-%'
        AND json_extract(t.body, '\$.done') = 1 AND abs(json_extract(t.body, '\$.weightKg') - 92.986) < 0.01"
else
  sets="SELECT json_extract(t.value, '\$.rir') AS rir FROM workout_sessions s, json_each(s.body, '\$.exercises') e, json_each(e.value, '\$.sets') t
        WHERE s.id NOT LIKE 'walk-%' AND json_extract(t.value, '\$.done') = 1 AND abs(json_extract(t.value, '\$.weightKg') - 92.986) < 0.01"
fi
for _ in 1 2 3 4 5; do
  found=$(ask "SELECT group_concat(coalesce(rir, 'none')) FROM ($sets);") || exit 1
  if [ "$found" = 2 ] || [ "$found" = 2.0 ]; then echo "Stored as 2 reps left."; exit 0; fi
  sleep 2
done
echo "::error::Expected one set of 205 lb with 2 reps left. Found: ${found:-no such set}."
exit 1
