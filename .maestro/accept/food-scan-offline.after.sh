#!/bin/bash
# The Telic server can be reached again.
exec bash "$(dirname "$0")/food-offline.after.sh"
