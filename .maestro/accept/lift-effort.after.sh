#!/bin/bash
# [LIFT-017] The stored value is still 2 reps left, whatever the screen called it.
bash "$(dirname "$0")/sub/lifter/effort-kept.sh" "${UDID:?}"
