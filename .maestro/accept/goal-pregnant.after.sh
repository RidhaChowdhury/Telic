#!/bin/bash
# [GOAL-007] The saved goal has no weight to land at and no pace.
bash "$(dirname "$0")/sub/goal-saved.sh" "${UDID:?}" "to maintain, with no weight to land at and no pace" "
  json_extract(body, '\$.direction') = 'maintain'
  AND json_extract(body, '\$.landKg') IS NULL
  AND json_extract(body, '\$.pace') IS NULL"
