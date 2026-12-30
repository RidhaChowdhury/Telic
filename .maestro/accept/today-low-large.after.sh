#!/bin/bash
xcrun simctl ui "${UDID:?}" appearance light && xcrun simctl ui "$UDID" content_size large
