-- LATER. From gyms/SPEC.md. The place list itself is a file per map square in R2.
-- Reports carry a random key per place. No account, no address, no time of day.
CREATE TABLE place_reports (place_id TEXT NOT NULL, piece TEXT NOT NULL, reporter_key TEXT NOT NULL, action TEXT NOT NULL CHECK (action IN ('broken', 'works', 'new', 'gone', 'here')), day TEXT NOT NULL, cell TEXT NOT NULL, PRIMARY KEY (place_id, piece, reporter_key));
CREATE INDEX place_reports_cell ON place_reports (cell);
CREATE TABLE place_suggestions (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, cell TEXT NOT NULL, reporter_key TEXT NOT NULL, day TEXT NOT NULL);
CREATE INDEX place_suggestions_cell ON place_suggestions (cell);
CREATE TABLE place_flags (place_id TEXT NOT NULL, piece TEXT NOT NULL, times INTEGER NOT NULL DEFAULT 1, handled_at TEXT, PRIMARY KEY (place_id, piece));
