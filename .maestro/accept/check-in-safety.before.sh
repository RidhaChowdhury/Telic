#!/bin/bash
bash "$(dirname "$0")/sub/checkin/seed.sh" "${UDID:?}" unsafe
