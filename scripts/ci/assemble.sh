#!/bin/bash
# Puts this commit's JavaScript into the compiled shell. Leaves app-build/Telic.app, signed to run locally.
set -euo pipefail
mkdir -p app-build && tar -xzf shell/shell.tgz -C app-build
app=app-build/Telic.app
rm -rf "$app/assets" "$app/main.jsbundle"
cp -R js-half/assets "$app/assets"
cp js-half/main.jsbundle "$app/main.jsbundle"
codesign --force --sign - --preserve-metadata=entitlements,identifier,flags --timestamp=none "$app"
codesign --verify --deep --strict "$app"

# A simulator app keeps its real entitlements inside the binary. Without this one, Apple Health never answers.
if ! grep -aq 'com.apple.developer.healthkit' "$app/Telic"; then
  echo "::error::The app lost its Apple Health entitlement"; exit 1
fi

# When the shell was compiled from this same commit, the result must hold the same files as Xcode's own build.
if [ -f shell/same-commit ] && [ "$(cat shell/same-commit)" = "$GITHUB_SHA" ]; then
  (cd "$app" && find . -type f -not -path '*/_CodeSignature/*' -exec shasum -a 256 {} + | sort -k2) > assembled.txt
  if ! diff <(cut -c67- shell/files.txt) <(cut -c67- assembled.txt) > names.diff; then
    head -40 names.diff; echo "::error::The assembled app has different files from a full build"; exit 1
  fi
  echo "Same $(wc -l < assembled.txt) files as a full build. Different contents:"
  diff shell/files.txt assembled.txt | grep '^>' | cut -c69- || echo "none"
fi
