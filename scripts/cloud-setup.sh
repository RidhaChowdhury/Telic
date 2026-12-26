#!/usr/bin/env bash
# Prepares a Claude Code cloud session: git author, dependencies, exercise set.
# Does nothing anywhere else. Safe to run again, and always exits 0.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0

cd "$(dirname "${BASH_SOURCE[0]}")/.." || { echo "cloud-setup: cannot find the repository"; exit 0; }
log="${TMPDIR:-/tmp}/cloud-setup.log"
: > "$log" 2>/dev/null || log=/dev/null
problems=0
say() { echo "cloud-setup: $*"; }
warn() { problems=$((problems + 1)); say "$*"; }

# Commits are authored by the owner. The address is GitHub's public noreply one.
set_git() { [ "$(git config --local --get "$1")" = "$2" ] || git config --local "$1" "$2" || warn "could not set git $1"; }
set_git user.name "Ridha Chowdhury"
set_git user.email "13602157+RidhaChowdhury@users.noreply.github.com"
if [ -n "${GIT_AUTHOR_NAME:-}${GIT_AUTHOR_EMAIL:-}${GIT_COMMITTER_NAME:-}${GIT_COMMITTER_EMAIL:-}" ]; then
  warn "GIT_AUTHOR_*/GIT_COMMITTER_* variables are set and override the repo author; unset them before committing"
fi

# The GitHub proxy refuses source archives of repositories not attached to the
# session, which is how fetch-exercises.mjs downloads. Fill its cache file by file
# from raw.githubusercontent.com instead; the script then works unchanged.
prefill_exercises() {
  local commit cache tmp raw count
  commit=$(sed -n "s/^const COMMIT = '\([0-9a-f]*\)';.*/\1/p" scripts/fetch-exercises.mjs)
  [ -n "$commit" ] || return 1
  cache="$HOME/.cache/telic-repdb/$commit"
  [ -f "$cache/ok" ] && return 0
  raw="https://raw.githubusercontent.com/RepDB/exercise-dataset/$commit"
  tmp=$(mktemp -d) || return 1
  mkdir -p "$tmp/images/flat"
  if curl -fsS --retry 2 --max-time 60 -o "$tmp/exercises.json" "$raw/exercises.json" 2>>"$log"; then
    (cd "$tmp" && RAW="$raw" node -e '
      for (const e of require("./exercises.json").exercises)
        for (const file of Object.values(e.images.flat))
          console.log(`url = "${process.env.RAW}/${file}"\noutput = "${file}"`);
    ' > urls.txt && timeout 150 curl -fsS --parallel --parallel-max 16 --retry 2 -K urls.txt) >>"$log" 2>&1
  fi
  count=$(find "$tmp/images/flat" -name '*.webp' -size +0 | wc -l | tr -d ' ')
  if grep -q "pictures: $count }" scripts/fetch-exercises.mjs; then
    rm -rf "$cache" && mkdir -p "$(dirname "$cache")" && mv "$tmp" "$cache" && printf '%s' "$commit" > "$cache/ok" && return 0
  fi
  echo "prefill: got $count pictures, not the expected number" >>"$log"
  rm -rf "$tmp"
  return 1
}

generated() { [ -f src/generated/exercises.stamp ] && [ -f src/generated/exerciseImages.ts ]; }
generated || { rm -f src/generated/exercises.stamp; prefill_exercises || say "could not prefill the exercise set from raw.githubusercontent.com"; }

# npm writes node_modules/.package-lock.json once the packages are in, before our
# postinstall runs, so a failed download does not count as a failed install.
installed=node_modules/.package-lock.json
ran_npm=false
if [ ! -f "$installed" ] || [ package-lock.json -nt "$installed" ]; then
  ran_npm=true
  if ! timeout 240 npm ci --no-audit --no-fund >>"$log" 2>&1; then
    if [ -f "$installed" ] && grep -q "Could not download the exercise set" "$log"; then
      say "packages installed; the exercise download in postinstall failed"
    else
      rm -f "$installed"
      warn "npm ci failed (log: $log). Run 'npm ci' by hand and check that registry.npmjs.org is reachable"
    fi
  fi
fi

# A no-op when the files are current. Not repeated straight after a failed npm ci.
if generated || [ "$ran_npm" = false ] || ls "$HOME"/.cache/telic-repdb/*/ok >/dev/null 2>&1; then
  node scripts/fetch-exercises.mjs >>"$log" 2>&1 || warn "the exercise script failed"
fi
if ! generated; then
  warn "exercise files are missing, so typecheck, the web preview and anything importing src/generated will fail (log: $log). There is no stub: allow raw.githubusercontent.com and run 'bash scripts/cloud-setup.sh' again, or rely on the GitHub Actions workflow, which downloads them itself. Never commit them"
fi

if [ "$problems" -eq 0 ]; then say "ready"; else say "finished with $problems problem(s), see above"; fi
exit 0
