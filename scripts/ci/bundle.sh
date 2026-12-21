#!/bin/bash
# Builds the JavaScript half of the app into js-half/, the way Xcode's bundle phase does.
set -euo pipefail
rm -rf js-half && mkdir -p js-half
entry=$(node -p "require('path').relative(process.cwd(), require.resolve('expo-router/entry'))")
npx expo export:embed --platform ios --dev false --minify false --entry-file "$entry" --bundle-output main.js --assets-dest js-half
case "$(uname -s)" in Darwin) bin=osx-bin ;; *) bin=linux64-bin ;; esac
hermesc="$(dirname "$(node -p "require.resolve('hermes-compiler/package.json')")")/hermesc/$bin/hermesc"
"$hermesc" -emit-binary -max-diagnostic-width=80 -O -w -out js-half/main.jsbundle main.js
rm main.js
echo "$(find js-half/assets -type f | wc -l) assets, bundle $(wc -c < js-half/main.jsbundle) bytes"
