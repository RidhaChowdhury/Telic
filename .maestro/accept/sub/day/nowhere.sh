#!/bin/bash
# nowhere.sh <simulator>: takes back what at-gym.sh did to the phone.
xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
xcrun simctl location "$1" clear && xcrun simctl privacy "$1" reset location com.telic.ios
