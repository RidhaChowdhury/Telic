#!/bin/bash
# [LOG-013] The ring round the disc, in the pictures add-button-running.yml has just taken: there on every tab while a
# workout or another session is running, and gone when it has ended. VoiceOver's words are checked in the flow itself.
here=$(dirname "$0")
failed=0

# look <name of the picture> ring|no-ring. Maestro keeps its pictures in a folder for each run, so the newest one counts.
look() {
  local file="" said picture
  while IFS= read -r picture; do
    if [ -z "$file" ] || [ "$picture" -nt "$file" ]; then file=$picture; fi
  done < <(find maestro-debug screens .maestro/screens -name "$1.png" 2>/dev/null)
  if [ -z "$file" ]; then echo "::error::$1: the flow left no such picture"; failed=1; return; fi
  if said=$(node "$here/sub/disc.mjs" "$file" "$2" 2>&1); then echo "$1: $said"; else echo "::error::$1: $said"; failed=1; fi
}

for tab in Today Progress Coach You; do
  look "running-1-$tab" ring
  look "running-3-$tab" no-ring
done
look running-4-Today ring
look running-6-Today no-ring
exit "$failed"
