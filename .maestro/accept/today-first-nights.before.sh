#!/bin/bash
bash "$(dirname "$0")/sub/nights/install.sh" "${UDID:?}" && bash "$(dirname "$0")/sub/day/seed.sh" "${UDID:?}" new
