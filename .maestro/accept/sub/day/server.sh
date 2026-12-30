#!/bin/bash
# server.sh off|on: the Mac stops answering for the Telic server, or answers again, as ios-smoke.yml does for its own offline
# step. Only for the walk's Mac on GitHub: it changes a file of the whole computer.
[ "$GITHUB_ACTIONS" = true ] || { echo "::error::Only on the walk's Mac."; exit 1; }
host=$(echo "$EXPO_PUBLIC_API_URL" | sed -E 's#https?://([^/]+).*#\1#')
[[ "$host" =~ ^[a-zA-Z0-9.-]+$ ]] || { echo "::error::The address of the server is not known."; exit 1; }
sudo sed -i '' "/ $host\$/d" /etc/hosts
if [ "$1" = off ]; then printf '127.0.0.1 %s\n::1 %s\n' "$host" "$host" | sudo tee -a /etc/hosts > /dev/null; fi
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder || true
if [ "$1" = off ]; then
  curl -s -m 5 -o /dev/null "$EXPO_PUBLIC_API_URL/v1/entries" && { echo "::error::The server is still reachable."; exit 1; }
fi
echo "The Telic server is $1."
