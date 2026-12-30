#!/bin/bash
# health-connected.sh <simulator> true|false: closes Telic and changes what it remembers about Apple Health, and nothing
# else. No screen can turn Health off again, and iOS does not let a test take the permission back.
xcrun simctl terminate "$1" com.telic.ios 2>/dev/null
data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
store=$(find "$data/Library" "$data/Documents" -path '*/RCTAsyncLocalStorage_V1/manifest.json' 2>/dev/null | head -n 1)
[ -n "$store" ] || { echo "::error::The app's settings file was not found."; exit 1; }
python3 - "$store" "$2" <<'PY'
import json, sys
path, on = sys.argv[1], sys.argv[2] == 'true'
kept = json.load(open(path))
found = 0
for key, value in kept.items():
    try:
        settings = json.loads(value)
    except (TypeError, ValueError):
        continue
    if isinstance(settings, dict) and 'healthConnected' in settings:
        settings['healthConnected'] = on
        kept[key] = json.dumps(settings)
        found += 1
if not found:
    sys.exit('::error::The test, not Recovery: healthConnected is not in the settings file any more. '
             'Tell .maestro/accept/sub/health-connected.sh where Telic keeps it now.')
json.dump(kept, open(path, 'w'))
print('Telic now thinks that Apple Health is ' + ('on.' if on else 'off.'))
PY
