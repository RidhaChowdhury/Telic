#!/bin/bash
# With no yes the app would not try to back up, and there would be no failure to see.
bash scripts/ci/say-yes.sh "${UDID:?}"
