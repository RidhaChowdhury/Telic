#!/bin/bash
# A phone that agreed to back up, and a server that does not answer. It answers again after 9 minutes by itself, because
# after.sh does not run when the flow failed.
here=$(cd "$(dirname "$0")" && pwd)
pid="${TMPDIR:-/tmp}/telic-server-on.pid"
bash "$here/sub/settings/fresh.sh" "${UDID:?}" || exit 1
bash "$here/../../scripts/ci/say-yes.sh" "$UDID" || exit 1
# From an earlier try of this flow.
[ -f "$pid" ] && kill "$(cat "$pid")" 2> /dev/null
nohup bash -c "sleep 540; bash '$here/sub/day/server.sh' on" > /dev/null 2>&1 &
echo $! > "$pid"
bash "$here/sub/day/server.sh" off
