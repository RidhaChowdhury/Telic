#!/bin/bash
# Only somebody who has signed in can back up. Before 1-log.yml the server could not be reached, so it happens here.
bash scripts/ci/say-yes.sh "${UDID:?}" "${EXPO_PUBLIC_API_URL:?}"
