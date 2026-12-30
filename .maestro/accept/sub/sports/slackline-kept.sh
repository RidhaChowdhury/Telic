#!/bin/bash
# slackline-kept.sh <simulator>: the one session that was done is stored under its own name, with its minutes and an effort
# of 6 that the person gave. The app saves a moment after a change, so this looks for up to 10 seconds.
. "$(dirname "$0")/log.sh"
for _ in 1 2 3 4 5; do
  found=$(sqlite3 -readonly -cmd '.timeout 10000' "$db" "
    SELECT json_extract(body, '\$.title') || ', ' || json_extract(body, '\$.sportId')
      || ', effort ' || coalesce(json_extract(body, '\$.effort.value'), 'none')
      || CASE WHEN json_extract(body, '\$.effort.guessed') = 0 THEN ' given' ELSE ' guessed' END
      || CASE WHEN json_extract(body, '\$.endedAt') IS NULL THEN ', still running'
              WHEN round(coalesce(json_extract(body, '\$.sport.minutes'),
                (julianday(json_extract(body, '\$.endedAt')) - julianday(json_extract(body, '\$.startedAt'))) * 1440)) BETWEEN 1 AND 3
              THEN ', 1 to 3 minutes' ELSE ', wrong minutes' END
    FROM records WHERE kind = 'session' AND deleted = 0;") || exit 1
  if [ "$found" = 'Slackline, custom:slackline, effort 6 given, 1 to 3 minutes' ]; then echo "Stored: $found."; exit 0; fi
  sleep 2
done
echo "::error::Expected one Slackline of 1 to 3 minutes with an effort of 6. Found: ${found:-no session}."
exit 1
