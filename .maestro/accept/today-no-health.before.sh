#!/bin/bash
bash "$(dirname "$0")/sub/day/seed.sh" "${UDID:?}" due && bash "$(dirname "$0")/sub/health-connected.sh" "${UDID:?}" false
