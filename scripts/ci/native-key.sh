#!/bin/bash
# Names the native half of the app: everything compiled by Xcode, nothing that is only JavaScript.
# Two commits with the same key can share one compiled app (the "shell").
set -euo pipefail
SHELL_VERSION=1 # raise by hand to force a fresh compile
native=$(npx @expo/fingerprint fingerprint:generate --platform ios | node -p "JSON.parse(require('fs').readFileSync(0,'utf8')).hash")
# Not in Expo's fingerprint: sounds copied in by a plugin, and widget layouts, which a build phase bakes into the extension.
extra=$({ git ls-files -s assets/sounds assets/icon.png babel.config.js; grep -rl "'widget'" src | sort | xargs git ls-files -s; } | git hash-object --stdin)
echo "$SHELL_VERSION-$native-$extra" | git hash-object --stdin | cut -c1-24
