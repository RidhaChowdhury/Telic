#!/bin/bash
# [FOOD-037] Over the target, the headline and the four bars are never red, in light and in dark.
# food-over.yml has just ended on Food day with a day far over its target. Maestro cannot change light and dark, so it is
# done here. sub/no-red.mjs looks at the picture.
phone=${UDID:?}
here=$(dirname "$0")
shots=.maestro/screens
mkdir -p "$shots"
trap 'xcrun simctl ui "$phone" appearance light' EXIT

failed=0
for mode in light dark; do
  said="no picture could be taken"
  ok=""
  xcrun simctl ui "$phone" appearance "$mode" || failed=1
  # The app gets 15 seconds to follow.
  for _ in 1 2 3 4 5; do
    sleep 3
    xcrun simctl io "$phone" screenshot --type=png "$shots/food-over-$mode.png" > /dev/null 2>&1 || continue
    if said=$(node "$here/sub/no-red.mjs" "$shots/food-over-$mode.png" "$mode" 2>&1); then ok=yes; break; fi
  done
  if [ -n "$ok" ]; then echo "food-over: $said"; else echo "::error::food-over $mode: $said"; failed=1; fi
done
exit "$failed"
