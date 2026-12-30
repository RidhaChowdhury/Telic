#!/bin/bash
# [SET-015] The phone holds no goal in force that loses weight, and knows that none may be set. The app saves a moment after a
# change, so this looks for up to 10 seconds.
set -- "${UDID:-}"
. "$(dirname "$0")/sub/lifter/log.sh"
for _ in 1 2 3 4 5; do
  losing=$(ask "SELECT count(*) FROM records WHERE kind = 'goal' AND deleted = 0 AND json_extract(body, '\$.endedOn') IS NULL AND json_extract(body, '\$.direction') = 'lose';") || exit 1
  none=$(ask "SELECT count(*) FROM records WHERE kind = 'profile' AND deleted = 0 AND json_extract(body, '\$.noLossTargets') = 1;") || exit 1
  if [ "$losing" = 0 ] && [ "$none" = 1 ]; then echo "No goal loses weight, and none may."; exit 0; fi
  sleep 2
done
echo "::error::Goals in force that lose weight: $losing. Profiles that allow no loss: $none."
exit 1
