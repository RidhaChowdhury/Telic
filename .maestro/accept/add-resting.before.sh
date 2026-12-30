#!/bin/bash
node "$(dirname "$0")/sub/add-history.mjs" "${UDID:?}" usual
