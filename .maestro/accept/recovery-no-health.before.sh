#!/bin/bash
bash "$(dirname "$0")/sub/health-connected.sh" "${UDID:?}" false
