-- R1.2. The points of a recorded route are one gzip file in R2, under the person's file key (health_files.sql).
CREATE TABLE tracks (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  edited_at TEXT NOT NULL,
  PRIMARY KEY (person_id, session_id)
);
