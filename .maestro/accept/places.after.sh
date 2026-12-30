#!/bin/bash
# No later flow on this Mac may be at a place, because its plates change every weight. places.yml is the last but one for the
# same reason: this does not run when the flow failed.
bash "$(dirname "$0")/sub/places/none.sh" "${UDID:?}"
