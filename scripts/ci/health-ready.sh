#!/bin/bash
# health-ready.sh <simulator> <boot time, epoch seconds> <limit in seconds from boot>
# Waits until the simulator's Apple Health service (healthd) says it is ready. launchctl lists it
# from boot, but it can be stuck starting for ten minutes or more (Dec 22: 11), and until then
# Apple's permission sheet does not open; it comes up later, over whatever screen is showing.
# In the walks of Dec 22 to 30 that were looked at, the line never showed: every wait ran to its limit, and
# on Xcode 27 healthd's messages read "compose failure". So the limit is in practice how long it waits.
udid=$1; booted=$2; limit=$3
ready='process == "healthd" AND eventMessage CONTAINS "Daemon Ready Observers"'
while :; do
  seen=$(xcrun simctl spawn "$udid" log show --last 30m --style compact --predicate "$ready" 2>/dev/null | grep -m1 'Daemon Ready Observers')
  waited=$(( $(date +%s) - booted ))
  if [ -n "$seen" ]; then
    echo "Apple Health is ready. Checked $waited s after boot. It said: $seen"
    exit 0
  fi
  if [ "$waited" -ge "$limit" ]; then
    echo "::warning::Apple Health did not say it was ready within $waited s of boot. Going on."
    xcrun simctl spawn "$udid" launchctl list | grep -i healthd || echo "healthd is not listed"
    xcrun simctl spawn "$udid" log show --last 30m --style compact --predicate 'process == "healthd"' 2>/dev/null | tail -20
    exit 0
  fi
  sleep 5
done
