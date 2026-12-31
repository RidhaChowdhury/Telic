# The file of the app's log on the simulator $1, in `db`. TELIC_DB names another one, to try these scripts without a Mac.
if [ -n "$TELIC_DB" ]; then
  db=$TELIC_DB
else
  data=$(xcrun simctl get_app_container "$1" com.telic.ios data) || exit 1
  case "$data" in */Containers/Data/Application/?*) ;; *) echo "Not an app folder: $data"; exit 1 ;; esac
  db="$data/Documents/SQLite/telic.db"
fi
[ -f "$db" ] || { echo "::error::Telic has no log yet: $db"; exit 1; }
ask() { sqlite3 -readonly -cmd '.timeout 10000' "$db" "$1"; }
shape=kv
[ "$(ask "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'records';")" = 1 ] && shape=records
