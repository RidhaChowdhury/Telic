#!/bin/bash
# Telic starts as if it was just installed.
bash "$(dirname "$0")/../../scripts/ci/empty-app.sh" "${UDID:?}"
