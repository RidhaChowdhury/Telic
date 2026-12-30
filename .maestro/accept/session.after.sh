#!/bin/bash
# [SPORT-008] The minutes and the effort are saved.
bash "$(dirname "$0")/sub/sports/slackline-kept.sh" "${UDID:?}" && bash "$(dirname "$0")/sub/sports/seed.sh" "${UDID:?}" gone
