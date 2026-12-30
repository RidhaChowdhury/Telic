#!/bin/bash
bash "$(dirname "$0")/sub/nights/install.sh" "${UDID:?}" && xcrun simctl ui "$UDID" appearance dark
