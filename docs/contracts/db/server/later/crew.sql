-- R1.1; live_sessions R1.2. From crew/SPEC.md. Holds only what was shared, never a copy of someone's log.
-- Rule on every read: a friend's own row in crew_levels, else the '*' row, else nothing; blocked either way: nothing.
CREATE TABLE crew_friends (
  a TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  since TEXT NOT NULL,
  PRIMARY KEY (a, b),
  CHECK (a < b)
);
CREATE INDEX crew_friends_b ON crew_friends (b);
CREATE TABLE crew_invites (id TEXT PRIMARY KEY NOT NULL, code_hash TEXT NOT NULL UNIQUE, person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, ends_at TEXT NOT NULL, used_at TEXT, cancelled_at TEXT);
CREATE INDEX crew_invites_person ON crew_invites (person_id);
CREATE TABLE crew_blocks (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, blocked_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, at TEXT NOT NULL, PRIMARY KEY (person_id, blocked_id));
CREATE TABLE crew_mutes (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, target TEXT NOT NULL, PRIMARY KEY (person_id, target));
CREATE TABLE crew_levels (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  viewer TEXT NOT NULL DEFAULT '*',
  stat TEXT NOT NULL CHECK (stat IN ('training', 'sleep', 'recovery', 'heart', 'steps', 'protein')),
  level INTEGER NOT NULL CHECK (level IN (0, 1, 2)),
  edited_at TEXT NOT NULL,
  PRIMARY KEY (person_id, viewer, stat)
);
CREATE TABLE crew_prefs (person_id TEXT PRIMARY KEY NOT NULL REFERENCES people (id) ON DELETE CASCADE, paused_at TEXT, zone TEXT NOT NULL, boards TEXT NOT NULL DEFAULT '[]');
-- `trend` and `full` are kept apart, so a trend answer cannot carry the full one by accident.
CREATE TABLE crew_days (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, day TEXT NOT NULL, stat TEXT NOT NULL, trend TEXT, "full" TEXT, version INTEGER NOT NULL, edited_at TEXT NOT NULL, PRIMARY KEY (person_id, day, stat));
CREATE TABLE crew_score_days (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  load INTEGER,
  planned INTEGER,
  done INTEGER,
  on_time INTEGER,
  steps INTEGER,
  sessions INTEGER,
  protein_hit INTEGER,
  flags INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL,
  PRIMARY KEY (person_id, day)
);
CREATE INDEX crew_score_days_day ON crew_score_days (day);
CREATE TABLE crew_score_weeks (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, week TEXT NOT NULL, usual_load INTEGER, usual_steps INTEGER, sat_out INTEGER NOT NULL DEFAULT 0 CHECK (sat_out IN (0, 1)), locked_at TEXT, PRIMARY KEY (person_id, week));
CREATE TABLE crew_challenges (id TEXT PRIMARY KEY NOT NULL, host_id TEXT REFERENCES people (id) ON DELETE SET NULL, kind TEXT NOT NULL, options TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('soon', 'live', 'closing', 'final', 'ended')));
CREATE TABLE crew_members (
  challenge_id TEXT NOT NULL REFERENCES crew_challenges (id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('asked', 'in', 'left', 'removed')),
  joined_at TEXT,
  final_score INTEGER,
  final_place INTEGER,
  PRIMARY KEY (challenge_id, person_id)
);
CREATE INDEX crew_members_person ON crew_members (person_id, state);
CREATE TABLE crew_nods (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, friend_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY (person_id, friend_id, day));
CREATE TABLE crew_reports (id TEXT PRIMARY KEY NOT NULL, person_id TEXT REFERENCES people (id) ON DELETE SET NULL, about TEXT NOT NULL, about_id TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL, handled_at TEXT, action TEXT);
CREATE TABLE push_tokens (device_id TEXT PRIMARY KEY NOT NULL REFERENCES devices (id) ON DELETE CASCADE, token TEXT NOT NULL, at TEXT NOT NULL);
-- A live session itself lives in its Durable Object. This row only finds it.
CREATE TABLE live_sessions (id TEXT PRIMARY KEY NOT NULL, person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, other_id TEXT REFERENCES people (id) ON DELETE SET NULL, code_hash TEXT UNIQUE, state TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT);
