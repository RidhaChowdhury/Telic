#!/bin/bash
# [GOAL-009] No weight was made up on the way: the saved goal has none, neither to start from nor to land at.
bash "$(dirname "$0")/sub/goal-saved.sh" "${UDID:?}" "a cut with no weight in it" "
  json_extract(body, '\$.direction') = 'lose'
  AND json_extract(body, '\$.startWeightKg') IS NULL
  AND json_extract(body, '\$.landKg') IS NULL"
