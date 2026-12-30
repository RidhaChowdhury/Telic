-- A turn in progress. `state` holds the messages between two requests and is emptied when the turn
-- ends. `result` holds the events that were sent, so a resend gives the same answer and is charged
-- once; it is emptied after 24 hours. The rest is counts, kept 30 days.
CREATE TABLE coach_turns (
  id TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('running', 'waiting', 'done', 'failed')),
  state TEXT,
  result TEXT,
  route TEXT NOT NULL CHECK (route IN ('full', 'light', 'rules')),
  tools TEXT,
  calls INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  first_ms INTEGER,
  total_ms INTEGER,
  stopped_by TEXT,
  started_at TEXT NOT NULL,
  touched_at TEXT NOT NULL,
  PRIMARY KEY (person_id, id)
);
CREATE INDEX coach_turns_touched ON coach_turns (touched_at);

-- Changes that were turned down, by the person, a rule or the check. Counted by what they would touch
-- and in which direction, never by their wording, over the whole chat and not per turn.
CREATE TABLE coach_refusals (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('person', 'rule', 'check')),
  times INTEGER NOT NULL DEFAULT 1,
  last_at TEXT NOT NULL,
  PRIMARY KEY (person_id, target)
);

-- Every answer of the decision model, for tuning. No person, no message text, no food name.
CREATE TABLE decision_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  at TEXT NOT NULL,
  decision TEXT NOT NULL,
  version INTEGER NOT NULL,
  question TEXT NOT NULL,
  model TEXT NOT NULL,
  p REAL,
  value TEXT NOT NULL,
  settled_by TEXT NOT NULL CHECK (settled_by IN ('model', 'fallback')),
  ms INTEGER NOT NULL,
  input_tokens INTEGER NOT NULL,
  outcome TEXT CHECK (outcome IN ('agreed', 'changed', 'refused'))
);
CREATE INDEX decision_log_at ON decision_log (at);
CREATE INDEX decision_log_name ON decision_log (decision, version, at);
