#!/bin/bash
# [REC-014] Recovery at 44, 45 and 75 has no colour anywhere, in dark.
xcrun simctl ui "${UDID:?}" appearance light
node "$(dirname "$0")/sub/no-colour.mjs" dark
