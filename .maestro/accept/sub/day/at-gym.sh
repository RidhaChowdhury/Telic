#!/bin/bash
# at-gym.sh <simulator>: the phone stands at the gym of the state at-gym, and Telic may know where it is while it is used.
here=$(dirname "$0")
bash "$here/seed.sh" "$1" at-gym || exit 1
at=$(node -e 'import(process.argv[1]).then((m) => console.log(m.GYM_AT.join(",")))' "$(cd "$here" && pwd)/seed.mjs") || exit 1
xcrun simctl location "$1" set "$at" && xcrun simctl privacy "$1" grant location com.telic.ios
