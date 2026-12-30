-- R1.1. Raw Apple Health readings are files in R2. D1 keeps one row per file and one key per person.
-- Deleting the key makes every file unreadable at once; the files themselves are erased within a day.
CREATE TABLE file_keys (person_id TEXT PRIMARY KEY NOT NULL REFERENCES people (id) ON DELETE CASCADE, wrapped_key TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE health_files (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('heart', 'recovery', 'activity', 'cycle')),
  day TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  edited_at TEXT NOT NULL,
  PRIMARY KEY (person_id, category, day)
);
-- R2 folders waiting to be erased. No person id: only the folder name.
CREATE TABLE erase_queue (prefix TEXT PRIMARY KEY NOT NULL, asked_at TEXT NOT NULL, done_at TEXT);
