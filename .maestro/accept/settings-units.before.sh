#!/bin/bash
# settings-units.after.sh compares with the weights stored now.
here=$(cd "$(dirname "$0")" && pwd)
bash "$here/sub/settings/fresh.sh" "${UDID:?}" || exit 1
bash "$here/sub/settings/weights.sh" "$UDID" > "${TMPDIR:-/tmp}/telic-weights-before.txt" || exit 1
echo "$(grep -c . "${TMPDIR:-/tmp}/telic-weights-before.txt") weights are stored."
