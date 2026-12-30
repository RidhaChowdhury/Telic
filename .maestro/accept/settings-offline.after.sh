#!/bin/bash
# [SET-013] The server answers again, Telic is opened, and the changed setting goes up by itself. A record that the server has
# is no longer marked as waiting (`dirty`).
here=$(cd "$(dirname "$0")" && pwd)
set -- "${UDID:-}"
. "$here/sub/lifter/log.sh"
changed="FROM records WHERE kind = 'setting' AND id = 'lift.effort.ask' AND deleted = 0 AND json_extract(body, '\$.value') = 0"
waiting=$(ask "SELECT count(*) $changed AND dirty = 1;")

pid="${TMPDIR:-/tmp}/telic-server-on.pid"
[ -f "$pid" ] && kill "$(cat "$pid")" 2> /dev/null
bash "$here/sub/day/server.sh" on || exit 1
[ "$waiting" = 1 ] || { echo "::error::The change was not stored, or not marked as waiting."; exit 1; }
xcrun simctl terminate "$1" com.telic.ios 2> /dev/null
xcrun simctl launch "$1" com.telic.ios > /dev/null || exit 1
for _ in $(seq 30); do
  if [ "$(ask "SELECT count(*) $changed AND dirty = 0;")" = 1 ]; then echo "The change has gone up."; exit 0; fi
  sleep 2
done
echo "::error::The change is still waiting a minute after the server answered again."
exit 1
