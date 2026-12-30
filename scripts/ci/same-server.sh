#!/usr/bin/env bash
# The version of the server code in this checkout, and whether that is what answers. Every build/* branch deploys to
# the one test server, so another branch can take it over while a walk runs, and the walk would prove the wrong code.
#   same-server.sh version            prints it. The deploy job gives it to the Worker
#   same-server.sh wait <url> [secs]  waits until the server at <url> runs it
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(git ls-files -s server src/contracts | shasum -a 256 | cut -c1-16)
[ "$1" = version ] && { echo "$version"; exit 0; }
end=$(($(date +%s) + ${3:-0}))
while :; do
  got=$(curl -s -m 10 "$2/v1/health" || true)
  case "$got" in *"\"version\":\"$version\""*) echo "The server runs this branch's code ($version)."; exit 0 ;; esac
  [ "$(date +%s)" -ge "$end" ] && break
  sleep 10
done
echo "::error::$2 does not run this branch's server code ($version). It answered: ${got:-nothing}. Run the workflow \"Deploy API\" on this branch, then walk again."
exit 1
