#!/bin/bash
# [GOAL-017] One goal is saved: a cut from 77.84 kg to a lighter range, not under 58.5 kg (a body mass index of 18.5 at
# 177.8 cm), at no more than 1% a week.
bash "$(dirname "$0")/sub/goal-saved.sh" "${UDID:?}" "a cut from 77.84 kg inside the limits" "
  json_extract(body, '\$.direction') = 'lose'
  AND abs(json_extract(body, '\$.startWeightKg') - 77.84) < 0.1
  AND json_extract(body, '\$.landKg.low') >= 58.4
  AND json_extract(body, '\$.landKg.high') < 77.84
  AND json_extract(body, '\$.pace.low') > 0
  AND json_extract(body, '\$.pace.high') <= 1"
