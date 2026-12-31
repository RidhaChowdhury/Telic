-- The database of a phone as the build before that one left it (user_version 1). Everybody in it is invented.
-- Made by that build's own code from its own actions, on commit b29125c of build/r1, and never edited since. It counted
-- water in one number on the recovery check, knew no consents, and backed up without asking: lastSyncAt says when. In it:
-- a program, a routine, an own exercise, two workouts, two foods and two checks with 750 and 500 ml. Everything was sent
-- at 12:30 on December 15. Not yet sent: at 19:00 food g-soup, at 19:05 the second 250 ml of that day.
CREATE TABLE food_entries (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL);
INSERT INTO food_entries VALUES ('g-toast', '2026-12-14', '2026-12-14T08:00:00.000Z', '{"id":"g-toast","day":"2026-12-14","at":"2026-12-14T08:00:00.000Z","meal":"breakfast","item":{"key":"quick:toast","name":"Toast with egg","brand":null,"servingLabel":"1 serving","perServing":{"kcal":280,"proteinG":12,"carbsG":null,"fatG":null},"barcode":null},"quantity":1,"source":"quick"}');
INSERT INTO food_entries VALUES ('g-soup', '2026-12-15', '2026-12-15T19:00:00.000Z', '{"id":"g-soup","day":"2026-12-15","at":"2026-12-15T19:00:00.000Z","meal":"dinner","item":{"key":"quick:soup","name":"Lentil soup","brand":null,"servingLabel":"1 serving","perServing":{"kcal":350,"proteinG":12,"carbsG":null,"fatG":null},"barcode":null},"quantity":1.5,"source":"quick"}');
CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
INSERT INTO kv VALUES ('profile', '{"v":{"sex":"male","birthYear":1988,"heightCm":182,"weightKg":81,"targetWeightKg":null,"goal":"gain","intensity":"steady","focus":"general","activity":"moderate","weightUnit":"lb","workoutTime":null,"notificationsPerDay":2,"waterTargetMl":2500,"noLossTargets":false}}', 1797152400000);
INSERT INTO kv VALUES ('outbox', '{"v":{"food:g-soup":12,"check:2026-12-15":13}}', 1797361500000);
INSERT INTO kv VALUES ('rev', '{"v":13}', 1797361500000);
INSERT INTO kv VALUES ('customExercises', '{"v":[{"id":"custom:rope-row","name":"Rope row","liftType":"compound","equipment":"cable","lowerBody":false,"primaryMuscles":["lats"],"secondaryMuscles":[],"custom":true}]}', 1797152700000);
INSERT INTO kv VALUES ('routines', '{"v":[{"id":"r-push","name":"Push","order":0,"exercises":[{"key":"bench-press","exerciseId":"bench-press","name":"Bench Press","liftType":"compound","equipment":"barbell","lowerBody":false,"sets":3,"repMin":5,"repMax":8,"stepKg":null,"restSec":null,"warmups":1,"superset":null}]}]}', 1797152760000);
INSERT INTO kv VALUES ('programs', '{"v":[{"id":"p-list","name":"Any day","kind":"list","days":["r-push"],"position":0,"lastDay":null,"block":null}]}', 1797152820000);
INSERT INTO kv VALUES ('lifting', '{"v":{"activeProgramId":"p-list","seeded":true,"askEffort":true,"restSec":{"compound":180,"two-muscle":120,"isolation":90},"warmupRestSec":60,"sound":true,"lockScreen":true,"focusAlerts":true,"bar":{"lb":45,"kg":20},"plates":{"lb":[45,35,25,10,5,2.5],"kg":[25,20,15,10,5,2.5,1.25]}}}', 1797152880000);
INSERT INTO kv VALUES ('lastSyncAt', '{"v":"2026-12-15T12:30:30.000Z"}', 1797337830000);
CREATE TABLE recovery_checks (day TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
INSERT INTO recovery_checks VALUES ('2026-12-14', '{"day":"2026-12-14","viewedAt":"2026-12-14T07:30:00.000Z","feel":4,"waterMl":750}');
INSERT INTO recovery_checks VALUES ('2026-12-15', '{"day":"2026-12-15","viewedAt":null,"feel":null,"waterMl":500}');
CREATE TABLE workout_sessions (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, body TEXT NOT NULL);
INSERT INTO workout_sessions VALUES ('g-push', '2026-12-14', '2026-12-14T18:00:00.000Z', '2026-12-14T18:40:00.000Z', '{"id":"g-push","kind":"lift","title":"Push","day":"2026-12-14","startedAt":"2026-12-14T18:00:00.000Z","endedAt":"2026-12-14T18:40:00.000Z","exercises":[{"name":"Bench Press","exerciseId":"bench-press","plan":{"key":"bench-press","exerciseId":"bench-press","name":"Bench Press","liftType":"compound","equipment":"barbell","lowerBody":false,"sets":3,"repMin":5,"repMax":8,"stepKg":null,"restSec":null,"warmups":1,"superset":null},"sets":[{"weightKg":60,"reps":8,"done":true},{"weightKg":62.5,"reps":6,"done":true,"rir":1}]},{"name":"Rope row","sets":[{"weightKg":25,"reps":12,"done":true}]}],"run":null,"mobility":null,"notes":""}');
INSERT INTO workout_sessions VALUES ('g-run', '2026-12-15', '2026-12-15T11:30:00.000Z', '2026-12-15T12:00:00.000Z', '{"id":"g-run","kind":"run","title":"Run","day":"2026-12-15","startedAt":"2026-12-15T11:30:00.000Z","endedAt":"2026-12-15T12:00:00.000Z","exercises":[],"run":{"distanceKm":5,"durationSec":1790},"mobility":null,"notes":""}');
CREATE INDEX food_entries_day ON food_entries (day);
CREATE INDEX workout_sessions_day ON workout_sessions (day);
PRAGMA user_version = 1;
