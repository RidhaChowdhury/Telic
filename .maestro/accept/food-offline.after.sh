#!/bin/bash
# The Telic server can be reached again.
[ "$GITHUB_ACTIONS" = true ] || { echo "Only on GitHub's Macs."; exit 1; }
host=$(echo "${EXPO_PUBLIC_API_URL:?}" | sed -E 's#https?://([^/]+).*#\1#')
sudo sed -i '' "/ $host\$/d" /etc/hosts
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
curl -s -m 10 -o /dev/null "$EXPO_PUBLIC_API_URL/v1/health" || { echo "::error::The server is still unreachable"; exit 1; }
