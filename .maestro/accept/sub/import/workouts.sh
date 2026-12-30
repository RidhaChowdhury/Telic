# count: how many workouts the log of the app on the simulator $1 holds. For ready.sh and added.sh.
if [ -n "$TELIC_DB" ]; then
  db=$TELIC_DB
else
  data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
  case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
  db="$data/Documents/SQLite/telic.db"
fi
[ -f "$db" ] || { echo "::error::Telic has no log yet: $db"; exit 1; }
ask() { sqlite3 -readonly -cmd '.timeout 10000' "$db" "$1"; }
# One `records` table, or the tables before it.
if [ "$(ask "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'records';")" = 1 ]; then
  count() { ask "SELECT count(*) FROM records WHERE kind = 'session' AND deleted = 0;"; }
else
  count() { ask 'SELECT count(*) FROM workout_sessions;'; }
fi
