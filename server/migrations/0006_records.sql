-- `records` becomes the only place the server reads. Until now `entries` was, and the copy that 0002 made was not
-- kept up to date. So everything is copied once more, and a workout is taken apart: the contract keeps a session and
-- a record for each set.
--
-- Safe to run again, and it has to be once the new Worker is live: until then the old one still writes to `entries`.
-- A second run takes only what is newer. Only a kind the person refused is left out. What does not look like a workout
-- stays as it is.

-- A phone the old Worker registered after 0002 has no person yet. A parked row never gets one (see below).
INSERT INTO people (id, apple_sub, name, created_at, seen_at)
SELECT id, apple_sub, name, created_at, created_at FROM accounts WHERE id NOT IN (SELECT id FROM people);
INSERT INTO people (id, created_at, seen_at)
SELECT id, created_at, created_at FROM devices
WHERE account_id IS NULL AND person_id IS NULL AND token_hash NOT LIKE 'parked:%' AND id NOT IN (SELECT id FROM people);
UPDATE devices SET person_id = coalesce(account_id, id) WHERE person_id IS NULL AND token_hash NOT LIKE 'parked:%';

-- When a no deletes records, the highest version that went stays here. See forgetRefused in server/src/consents.ts.
CREATE TABLE IF NOT EXISTS version_floors (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (person_id, kind)
);

-- Where the two owners of a phone differ, the old Worker moved it to somebody else, and did not say when. Then nobody
-- can tell who wrote an entry, except where the first person has the same id from then or later. Those go to a row of
-- the first person. All others are parked on a row of nobody. The rule and its reason are in docs/SCHEMA.md, section 7;
-- leaveEntries in server/src/people.ts does the same. Each move gets rows of its own, so no copy ever replaces another.
-- A nameless first person is the same person, who had not signed in yet.
INSERT INTO devices (id, token_hash, account_id, created_at, person_id, seen_at)
SELECT d.id || ':left:' || n.at, 'left:' || d.id || ':' || n.at, (SELECT id FROM accounts WHERE id = p.id), d.created_at, p.id, d.seen_at
FROM devices d JOIN people p ON p.id = d.person_id JOIN (
  SELECT o.id, (SELECT count(*) FROM devices x WHERE x.id >= o.id || ':left:' AND x.id < o.id || ':left;') AS at FROM devices o
) n ON n.id = d.id
WHERE d.account_id <> d.person_id AND p.apple_sub IS NOT NULL;
INSERT INTO devices (id, token_hash, account_id, created_at, person_id, seen_at)
SELECT d.id || ':parked:' || n.at, 'parked:' || d.id || ':' || n.at, NULL, d.created_at, NULL, d.seen_at
FROM devices d JOIN people p ON p.id = d.person_id JOIN (
  SELECT o.id, (SELECT count(*) FROM devices x WHERE x.id >= o.id || ':parked:' AND x.id < o.id || ':parked;') AS at FROM devices o
) n ON n.id = d.id
WHERE d.account_id <> d.person_id AND p.apple_sub IS NOT NULL;
UPDATE entries SET device_id = moved.id || CASE
  WHEN EXISTS (SELECT 1 FROM records r WHERE r.person_id = moved.first AND r.id = entries.id AND r.edited_at >= entries.updated_at)
  THEN ':left:' ELSE ':parked:' END || moved.at
FROM (
  SELECT d.id, p.id AS first,
    (SELECT count(*) - 1 FROM devices x WHERE x.id >= d.id || ':parked:' AND x.id < d.id || ':parked;') AS at
  FROM devices d JOIN people p ON p.id = d.person_id
  WHERE d.account_id <> d.person_id AND p.apple_sub IS NOT NULL
) moved
WHERE entries.device_id = moved.id;
-- What comes from now on is certain to be the second person's. Where the two tables name them differently, the phone
-- waits, and so its entries are parked again next time.
UPDATE devices SET person_id = account_id
WHERE account_id <> person_id AND EXISTS (SELECT 1 FROM people p WHERE p.id = devices.person_id AND p.apple_sub IS NOT NULL)
  AND EXISTS (SELECT 1 FROM people s JOIN accounts a ON a.id = s.id AND a.apple_sub = s.apple_sub WHERE s.id = devices.account_id);

-- The newest copy of each entry of a person, unless `records` has a later edit. seq 0 marks what is new here.
-- The old Worker never asked, so it may have kept what the person had refused. That does not come back. Which yes a
-- kind needs is in src/contracts/records.ts, and these are the kinds `entries` can hold.
INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
SELECT owner, id, kind, 1 + coalesce((SELECT f.version FROM version_floors f WHERE f.person_id = owner AND f.kind = newest.kind), 0),
  updated_at, 0, CASE WHEN deleted = 1 THEN NULL ELSE body END, deleted, device_id, updated_at
FROM (
  SELECT coalesce(d.account_id, d.person_id) AS owner, e.*, row_number() OVER (
    PARTITION BY coalesce(d.account_id, d.person_id), e.id ORDER BY e.updated_at DESC, e.device_id
  ) AS place
  FROM entries e JOIN devices d ON d.id = e.device_id AND d.token_hash NOT LIKE 'parked:%'
) newest
WHERE place = 1 AND (deleted = 1 OR body IS NOT NULL) AND NOT EXISTS (
  SELECT 1
  FROM json_each('{"profile":"body","prefs":"training","lifting":"training","session":"training","routine":"training","program":"training","exercise":"training","food":"food","water":"food","check":"recovery"}') needs
  JOIN consents c ON c.kind = needs.value
  WHERE needs.key = newest.kind AND c.person_id = newest.owner AND c.granted = 0
)
ON CONFLICT (person_id, id) DO UPDATE SET
  version = max(records.version + 1, excluded.version), edited_at = excluded.edited_at, seq = 0, body = excluded.body,
  deleted = excluded.deleted, device_id = excluded.device_id, received_at = excluded.received_at
WHERE excluded.edited_at > records.edited_at;

CREATE INDEX IF NOT EXISTS records_session ON records (person_id, json_extract(body, '$.sessionId')) WHERE kind = 'set';

-- 1. Every lift gets its key: the one of its plan, or its place when it was typed in by name. An imported workout can
-- hold one lift twice, so the second gets a key of its own, or each would show the sets of both.
-- Only this step looks at the shape, and it marks what it took with seq -1. The next steps go by that mark alone: a
-- body cannot make itself look checked, and one thing in it that is not a lift or a set would stop the whole deploy.
UPDATE records SET seq = -1, body = json_set(body, '$.exercises', json((
  SELECT json_group_array(json(lift)) FROM (
    SELECT json_set(value, '$.key', CASE WHEN nth = 1 THEN name ELSE name || '~' || nth END) AS lift
    FROM (
      SELECT value, key AS place, name, row_number() OVER (PARTITION BY name ORDER BY key) AS nth
      FROM (
        SELECT e.value, e.key, CASE WHEN json_type(e.value, '$.plan.key') = 'text' THEN json_extract(e.value, '$.plan.key')
          ELSE 'x' || e.key END AS name
        FROM json_each(records.body, '$.exercises') e
      )
    )
    ORDER BY place
  )
)))
WHERE kind = 'session' AND deleted = 0 AND CASE
  WHEN NOT json_valid(body) THEN 0
  WHEN json_type(body, '$.exercises') IS NOT 'array' OR json_array_length(body, '$.exercises') = 0 THEN 0
  ELSE NOT EXISTS (
    SELECT 1 FROM json_each(records.body, '$.exercises') e
    WHERE CASE WHEN e.type <> 'object' THEN 1 WHEN json_type(e.value, '$.sets') IS NOT 'array' THEN 1
      ELSE EXISTS (SELECT 1 FROM json_each(e.value, '$.sets') s WHERE s.type <> 'object') END
  )
END;

-- 2. A record for each set. Its place names it, unless it has an id. Two that would get the same id both stay.
INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
SELECT person_id, 'set:' || id, 'set',
  1 + coalesce((SELECT f.version FROM version_floors f WHERE f.person_id = split.person_id AND f.kind = 'set'), 0), edited_at, 0,
  json_set(one, '$.id', id, '$.sessionId', session, '$.exerciseKey', lift, '$.order', place), 0, device_id, received_at
FROM (
  SELECT *, CASE WHEN nth = 1 THEN named ELSE named || '~' || nth END AS id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY person_id, named ORDER BY session, lift_place, place) AS nth
    FROM (
      SELECT r.person_id, r.edited_at, r.device_id, r.received_at, substr(r.id, 9) AS session, e.key AS lift_place,
        json_extract(e.value, '$.key') AS lift, s.key AS place, s.value AS one,
        CASE WHEN json_type(s.value, '$.id') = 'text' THEN json_extract(s.value, '$.id')
          ELSE replace(substr(r.id, 9) || '.' || json_extract(e.value, '$.key') || '.' || s.key, ' ', '_') END AS named
      FROM records r, json_each(r.body, '$.exercises') e, json_each(e.value, '$.sets') s
      WHERE r.seq = -1
    )
  )
) split
WHERE true
ON CONFLICT (person_id, id) DO UPDATE SET
  version = max(records.version + 1, excluded.version), edited_at = excluded.edited_at, seq = 0, body = excluded.body,
  deleted = 0, device_id = excluded.device_id, received_at = excluded.received_at
WHERE excluded.edited_at > records.edited_at;

-- 3. In a second run the workout may have been sent again without a set it had, or without any lifts, or removed. Then
-- the set goes too: a removed workout leaves nothing of itself behind but ids.
UPDATE records SET version = records.version + 1, edited_at = w.edited_at, seq = 0,
  body = NULL, deleted = 1
FROM records w
WHERE records.kind = 'set' AND records.deleted = 0
  AND w.person_id = records.person_id AND w.id = 'session:' || json_extract(records.body, '$.sessionId')
  AND (w.deleted = 1 OR (w.seq < 1 AND records.edited_at < w.edited_at));

-- 4. The session keeps its lifts, without their sets.
UPDATE records SET body = json_set(body, '$.exercises', json((
  SELECT json_group_array(json(lift)) FROM (
    SELECT json_remove(e.value, '$.sets') AS lift FROM json_each(records.body, '$.exercises') e ORDER BY e.key
  )
)))
WHERE seq = -1;

-- Every row gets a number of its own, so a phone can go on from any of them. 0002 gave all its copies number 1.
UPDATE records SET seq = (SELECT seq FROM sync_clock) + n.place
FROM (SELECT person_id, id, row_number() OVER (ORDER BY person_id, id) AS place FROM records WHERE seq < 2) n
WHERE records.person_id = n.person_id AND records.id = n.id;
UPDATE sync_clock SET seq = max(seq, coalesce((SELECT max(seq) FROM records), 0));
