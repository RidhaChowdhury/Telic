#!/bin/bash
xcrun simctl ui "${UDID:?}" appearance light
bash "$(dirname "$0")/sub/nights/install.sh" "$UDID"
