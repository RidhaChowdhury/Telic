#!/bin/bash
bash "$(dirname "$0")/sub/checkin/saved.sh" "${UDID:?}" without-sets
