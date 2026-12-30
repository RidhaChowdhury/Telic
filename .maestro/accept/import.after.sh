#!/bin/bash
# [IMP-005] [IMP-007] Nothing was added, not by the wrong file and not by coming back later.
bash "$(dirname "$0")/sub/import/added.sh" "${UDID:?}" 0
