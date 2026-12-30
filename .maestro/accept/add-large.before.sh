#!/bin/bash
# Maestro cannot change the size of the text, so it is done here. This is the largest one there is.
node "$(dirname "$0")/sub/add-history.mjs" "${UDID:?}" usual || exit 1
xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
