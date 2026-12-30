#!/bin/bash
# [SET-004] After pounds, kilograms and pounds again, every stored weight is the same to the last digit.
here=$(cd "$(dirname "$0")" && pwd)
before="${TMPDIR:-/tmp}/telic-weights-before.txt"
[ -s "$before" ] || { echo "::error::No weights were noted before the flow."; exit 1; }
now=$(bash "$here/sub/settings/weights.sh" "${UDID:-}") || exit 1
diff "$before" <(echo "$now") || { echo "::error::Stored weights have changed (< before, > now)."; exit 1; }
echo "The stored weights are the same."
