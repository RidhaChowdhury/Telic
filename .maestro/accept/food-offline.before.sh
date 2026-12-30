#!/bin/bash
# Maestro cannot switch on airplane mode, so this Mac stops answering for the Telic server, as in the offline step of
# ios-smoke.yml. It changes the Mac it runs on, so only on GitHub's.
[ "$GITHUB_ACTIONS" = true ] || { echo "Only on GitHub's Macs."; exit 1; }
host=$(echo "${EXPO_PUBLIC_API_URL:?}" | sed -E 's#https?://([^/]+).*#\1#')
grep -q " $host\$" /etc/hosts || printf '127.0.0.1 %s\n::1 %s\n' "$host" "$host" | sudo tee -a /etc/hosts >/dev/null
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
if curl -s -m 5 -o /dev/null "$EXPO_PUBLIC_API_URL/v1/health"; then echo "::error::The server is still reachable"; exit 1; fi
