#!/bin/bash
# [IMP-006] The two workouts of the file are added, and no more.
bash "$(dirname "$0")/sub/import/added.sh" "${UDID:?}" 2
