#!/bin/bash
# The server answers again after 5 minutes by itself: after.sh does not run when the flow failed.
here=$(cd "$(dirname "$0")" && pwd)
bash "$here/sub/day/seed.sh" "${UDID:?}" eaten || exit 1
nohup bash -c "sleep 300; bash '$here/sub/day/server.sh' on" > /dev/null 2>&1 &
bash "$here/sub/day/server.sh" off
