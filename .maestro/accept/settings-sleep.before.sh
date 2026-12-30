#!/bin/bash
here=$(cd "$(dirname "$0")" && pwd)
bash "$here/sub/nights/install.sh" "${UDID:?}" || exit 1
bash "$here/sub/settings/fresh.sh" "$UDID"
