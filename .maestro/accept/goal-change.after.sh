#!/bin/bash
# [GOAL-019] After two changes one goal is in force: a bulk to a range above 77.84 kg, in kilograms.
bash "$(dirname "$0")/sub/goal-saved.sh" "${UDID:?}" "a bulk from 77.84 kg to a heavier range" "
  json_extract(body, '\$.direction') = 'gain'
  AND json_extract(body, '\$.landKg.low') > 77
  AND json_extract(body, '\$.landKg.high') > json_extract(body, '\$.landKg.low')
  AND json_extract(body, '\$.landKg.high') < 100"
