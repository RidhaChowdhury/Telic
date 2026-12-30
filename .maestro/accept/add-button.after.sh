#!/bin/bash
# [LOG-012] The + in light, in dark, with more contrast and with larger text, measured on the simulator's own screen.
# add-button.yml has just ended on Today with nothing running. Maestro cannot change these four, so they are set here.
# The pictures are kept for design-checker, who also compares the ring of bar colour, the top line and the labels with Add-Button.
phone=${UDID:?}
here=$(dirname "$0")
shots=.maestro/screens
mkdir -p "$shots"

usual() {
  xcrun simctl ui "$phone" appearance light
  xcrun simctl ui "$phone" increase_contrast disabled
  xcrun simctl ui "$phone" content_size large
}
trap usual EXIT

failed=0
# look <name of the picture> <size of the disc> light|dark: gives the app 15 seconds to follow the setting.
look() {
  local said
  for _ in 1 2 3 4 5; do
    sleep 3
    xcrun simctl io "$phone" screenshot --type=png "$shots/$1.png" > /dev/null 2>&1 || continue
    if said=$(node "$here/sub/disc.mjs" "$shots/$1.png" "$2" "$3" 2>&1); then echo "$1: $said"; return; fi
  done
  echo "::error::$1: ${said:-no picture could be taken}"
  failed=1
}

usual
look log-012-light 48 light
xcrun simctl ui "$phone" appearance dark || failed=1
look log-012-dark 48 dark
xcrun simctl ui "$phone" increase_contrast enabled || failed=1
look log-012-dark-contrast 48 dark
xcrun simctl ui "$phone" appearance light || failed=1
look log-012-light-contrast 48 light
xcrun simctl ui "$phone" increase_contrast disabled || failed=1
# The first of the accessibility sizes. The disc grows there, the bar does not.
xcrun simctl ui "$phone" content_size accessibility-medium || failed=1
look log-012-large 52 light
exit "$failed"
