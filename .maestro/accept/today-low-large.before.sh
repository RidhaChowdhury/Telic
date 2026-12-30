#!/bin/bash
bash "$(dirname "$0")/sub/nights/install.sh" "${UDID:?}" && bash "$(dirname "$0")/sub/day/seed.sh" "${UDID:?}" due || exit 1
xcrun simctl ui "$UDID" appearance dark
xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
