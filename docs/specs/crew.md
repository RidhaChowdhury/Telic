# Crew: spec

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Crew by invite, sharing and one weekly challenge are R1.1. Boards against everyone and training together are R1.2.
- Running costs were removed from this copy.

Lane: crew. Files: `Crew.dc.html` (all of Crew), `Crew-Live.dc.html` (train together). Ships after Release 1. When it ships, Crew takes its place in the tab bar and Coach keeps its header button.
Tested in a desktop browser only. On the canvas the other person is acted out by timers; nothing here has talked to a server or a phone.

## 1. Purpose

A few people you know, competing fairly and training together.

- **Board.** One weekly board. Your score is against your own usual week, so a beginner and an advanced person can both win, whatever they do.
- **Challenges.** Seven kinds, one of them with no ranking at all.
- **Who sees what.** Six stats, each off, trend or full, for everyone or for one friend, with a live preview.
- **Train together.** Two phones, one session, in the same place or apart.

There is no feed, no comments, no chat, no free text and no public anything.

### Directions looked at

| Direction | Verdict |
|---|---|
| A. Public leagues of strangers (Duolingo style, Strava segments) | Rejected: strangers mean moderation, health data in front of people you do not know, and an empty room at launch |
| B. Raw totals (Google Health steps and cardio load, Hevy heaviest lift) | Rejected as the default: the same person wins every week. In a study of 516 Fitbit users, leaderboards raised steps about 15% for the least active and cut them about 5% for the already active, worst on small boards ([Hydari et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC10403254)). Totals remain an option inside a challenge |
| **C. Small crew, each against their own usual, with a ceiling** | **Built** |

What was borrowed: the daily ceiling from Apple's competitions ([600 points a day](https://www.macrumors.com/how-to/start-an-activity-competition-in-watchos-5)), the group goal and host controls from [Strava group challenges](https://support.strava.com/en-us/articles/15401736-how-do-group-challenges-work-on-strava), per-person per-stat choice and a pause from [WHOOP Humans](https://the5krunner.com/2026/11/12/whoop-humans), one-starts-other-joins from [Spotify Jam](https://support.spotify.com/us/article/jam/). Changed on purpose from Jam: if the person who started leaves, the session does not end for the other.

## 2. Screens and states

One component per file; `start` picks the state. All take `theme` light/dark and `size` normal/large.

| Board file | `start` | Shows |
|---|---|---|
| Crew | crew | Board, Train together, challenges, friends, What they see |
| Crew-Friend, -Dev, -Quiet | friend, lifter, quiet | A friend at the level they allow. Quiet = not synced |
| (state) | climber, scores | Kai (climbs, trends). Sam (scores only) |
| Crew-See | see | Everyone, each friend, Pause sharing, Blocked |
| Crew-Share, -Share-All | share, shareall | What Maya sees, with preview |
| Crew-Week | week | Sleep by 11 |
| Crew-Challenge | challenge | 45 sessions together |
| Crew-New | new (setup, invited are states) | Pick a kind, then set it up |
| Crew-Finish | finish (tie is a state) | Last week, final |
| Crew-Start, -Empty, -Pending, -Join | signedout, empty, pending, join | Before the first friend |
| Crew-Offline | offline | As of 08:12 |
| (state) | score, out, monday, notin, removed, young | How a score adds up; sitting out; a new week; not on the board; removed from a challenge; under 18 |
| Crew-Live, -Live-Dark | new | Who, where, what |
| Crew-Live-Set | same | Their turn |
| Crew-Live-Lost | lost | They lost signal |
| (state) | asked, invited, rest, set, apart, offline, left, clock, finish, done | The rest of a live session |

| State | Rule |
|---|---|
| Loading | Last saved copy at once, no spinner. First ever load: row outlines in `--off` for at most 10 s, then "Can't load. Try again" |
| Empty | Signed out: a sample board and Sign in with Apple. Signed in, nobody: one button, Invite someone |
| Offline | Saved copy with "As of". Reading works. Nods, level changes and leaving wait and say so. New challenge, inviting, removing and Train together say "Needs signal" |
| Quiet week | Everyone at 0% and no places until somebody has a score |
| Not synced | "Not synced since Sunday", no score, no place. Never drawn as zero |
| Error | A failed change goes back to what the server has, with "Didn't save. Try again" |
| Denied | Health off: scores use sessions recorded in Telic; steps and sleep boards say what is missing. Notifications off: everything still shows in Crew |
| Under 18 | "Crew opens at 18." Setup already refuses under 18 (decided); this is the second lock |
| Large text | Rows wrap and sheets scroll. Nothing is cut at 1.35x. Test in the app at the largest accessibility size |

## 3. Interactions

**Board.** Effort, Days, Sleep, Steps. The vertical line is the person's own usual week (or planned days). The pale part of your bar is what today's planned session would add; only you see it. Tap a friend: their page. Tap yourself: how it adds up, plus two switches: on this board, and Sit this week out. You see a board only while you are on it. Default: off until you tap Join, each of the four separately. The canvas shows three already joined and Steps not.

**Sit this week out.** You leave the ranking, friends see only "Sitting this week out", and the week is left out of your usual. When the coach has you paused as sick or hurt, it offers this; it never switches it on for you and never tells friends why.

**Finish.** A week ends Sunday 23:59 in each person's own time zone. Scores stay open for late syncs until 12 hours after the last person's Sunday ends, then lock for good. Same whole-number score, same place: 1, 1, 3. Ties are never broken, least of all by who did more.

**Challenges**

| Kind | Score | Options |
|---|---|---|
| Beat your usual | Effort, each week capped at 120, then averaged | 1, 2, 4 weeks |
| Show up | Planned training days done | same |
| Together | Sessions of 15 minutes or more, two a day at most, one shared number, no ranking | goal, steps of 5 |
| Sleep on time | Nights in bed by a set time | 21:00 to 01:30, 15 minute steps |
| Steps | Own usual, or the count | |
| One sport | Own usual, or total distance or time | any sport the person has ([sports.md](sports.md), part B) |
| Protein days | Days they hit their own target | |

Never offered, by the server or the app: weight, weight lost, body fat, calories eaten or burned, food amounts, hours asleep, least sleep, fasting, streaks without rest days.
Up to 20 people, 10 open challenges a person. Names are made from the settings, so nobody types one. Starts today or next Monday; a start today counts from local midnight. The host can add, remove or end; anyone can leave. A person who leaves or is removed drops off the ranking; in Together what they added stays. A removed person sees one line, "You are no longer in this one", which clears on tap. If the host deletes their account, the longest-standing member becomes host.

**Who sees what**

| Stat | Trend | Full |
|---|---|---|
| Training | Which days | Sessions, sets, distance, records |
| Sleep | Seven bars against their usual | Time asleep, bed and wake |
| Recovery | The word | The word and the number |
| Heart | As usual or off its usual | Resting rate and HRV |
| Steps | Bars against their usual | The count |
| Protein days | How many | Which |

- Four shortcuts: Scores (all off), Training (training full, the default for a new friend), Trends, Everything.
- **Everyone** is one rule. Changing anything on a friend's own sheet makes a rule for that friend only; "Same as everyone" removes it. Changing Everyone never touches a friend with their own rule.
- Three rings: people in a challenge who are not your friends see your name and score only; friends see Everyone; a friend with their own rule sees that.
- The preview is the same component the friend gets, fed the same server answer.
- **Pause sharing** freezes what friends see at that moment. They are not told. Boards you are on keep working.
- Never shared, no switch: weight, calories, food items, medicine, injuries and illness, mood and notes, cycle, places. Routes are off and follow the run lane's trimming if ever turned on.

**Friends.** Invite by link: works once, 14 days, stops working if cancelled. Joining sets levels before anything is shown. Mute stops their notifications. Remove: both stop seeing each other at once, nobody is told. Block: remove, plus they cannot invite you, join what you host or find you; inside a challenge you both stay in, each is left out of the other's view and places close up. Report: reason, no free text, then an offer to block.

### Train together

1. **Start.** Pick one friend, Same place or Apart, and your plan, theirs (only if they share training with you) or Each our own. They get a push and a code works for 10 minutes. You can start without them and they join mid way.
2. **Join.** They see the lifts with their own last weights, can swap any lift for themselves, and join. Joining shares both people's sets for that session only, whatever the usual levels are. "Hide my weights" sends reps only.
3. **Same place.** You take turns. Your rest is their set. With one bar between you it says what to change on each side, worked out from the two weights and that gym's plates (gyms lane). "Go anyway" lets you jump in.
4. **Apart.** You both lift. The clock starts when both sets are in and is the same on both phones. Either can add 15 seconds for both; starting early affects only you.
5. **Moving on.** The next lift opens when both have finished this one. If one person finishes or leaves, the other is never held up.
6. **They lose signal.** Their side fades, your workout goes on. In the same place you can tap "Dev's set is done"; it shows as an outline until their phone confirms or corrects it. Their phone always wins about their sets.
7. **You lose signal.** Everything keeps working on the phone, with "No signal. Your sets are saved on this phone." They are sent when it returns.
8. **Leaving.** Finish offers both (the other is asked) or just you. The person who started has no special power.
9. **Each our own.** One shared clock, each person in their own sport and own recorder, a nod, and a five minute break for both.
10. **Done.** Both sets of numbers side by side, a cup for records, no totals compared, and "Again next week", which goes in the plan only when both say yes.

Weights shown are each person's last ones. Nobody is given a target weight.

## 4. Scoring

`src/domain/crew/score.ts`, pure, used by the server (the only place that decides) and by the phone (to show how it adds up). Load is the sports lane's: minutes times effort 1 to 10 ([sports.md](sports.md), part B, section 5).

```ts
export const CAP = 120;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const half = (x: number) => Math.floor(x + 0.5);

/** weeks: newest first, complete weeks before this one. out = sat out (no reason stored). */
export function usualWeek(weeks: { load: number; out: boolean }[]): number {
  const six = weeks.slice(0, 6), counted = six.filter((w) => !w.out).map((w) => w.load);
  if (counted.length < 2) return 450;                       // new here: 150 easy minutes x 3
  const back = six.filter((w) => w.out).length >= 2;        // coming back: no guard
  const best = Math.max(...weeks.slice(0, 12).filter((w) => !w.out).map((w) => w.load));
  return Math.max(225, median(counted), back ? 0 : 0.7 * best);
}
/** effort 1 to 10. own = this person's last 10 efforts in the same sport. */
export function sessionLoad(minutes: number, effort: number, own: number[]): number {
  const e = own.length >= 3 ? Math.min(effort, median(own) + 2) : Math.min(effort, 8);
  return Math.min(minutes, 240) * e;
}
export function effortScore(dayLoads: number[], usual: number): number {
  const perDay = Math.max(0.5 * usual, 300);
  const sum = dayLoads.reduce((a, d) => a + Math.min(d, perDay), 0);
  return Math.min(CAP, half((sum / usual) * 100));
}
export const daysScore = (done: number, planned: number) => (planned < 1 ? null : half((Math.min(done, planned) / planned) * 100));
/** 1, 1, 3. null = sitting out or not synced: listed last, no place. */
export function places(scores: (number | null)[]): (number | null)[] {
  return scores.map((s) => (s === null ? null : 1 + scores.filter((x) => x !== null && x > s).length));
}
```

- Steps: `min(120, round(steps / usual steps))`, usual = the same median, floor 21,000 a week. Sleep on the board: nights in bed within 30 minutes of the person's own target. In a Sleep on time challenge: by the time set, exactly.
- The usual week is fixed on Monday and cannot move during the week.
- The effort number a person did not give is filled by kind (3, 5, 8) and counts as given.
- `null` days score (no plan that week) shows as sitting out.

**Worked examples** (run against this code; make them Jest tests)

| Case | In | Out |
|---|---|---|
| Canvas, Tuesday | loads 66, 126, 364, 540, 315 over usual 1900, 675, 1080, 2470, 2610 | 3, 19, 34, 22, 12; places 5, 3, 1, 2, 4 |
| Raw load would have said | 540, 364, 315, 126, 66 | Kai first and Maya fourth. Against their own usual Maya is third |
| Usual | 1900 1800 2000 1950 1700 2100 | 1925 |
| New person | one week of 400 | 450 |
| Coasting to win later | five weeks of 300 after one of 2000 | 1400, not 300 |
| Back from injury | out, out, 500, 1900, 1800, 1900 | 1850, guard off |
| Very light weeks | 100 120 90 | 225 |
| Sudden "10 out of 10" | 60 min at 10, own usual 6 | 480, not 600 |
| One giant day | 3000 in a day, usual 1000 | 50 |
| Three big days | 500 500 500, usual 1000 | 120, not 150 |
| Days | 1 of 3; 6 of 5; none planned | 33; 100; null |
| Tie | 112 112 104 97 null | 1 1 3 4 none |

### Hard to cheat

1. Typed-in entries never count. HealthKit marks them with [HKMetadataKeyWasUserEntered](https://developer.apple.com/documentation/HealthKit/HKMetadataKeyWasUserEntered.md). Counted: samples from a watch or phone sensor, sessions recorded live in Telic, connected services that say a device recorded it.
2. One session, one count: the app's existing merge rules remove copies from several sources; the server refuses overlapping sessions.
3. Out of range is set aside, not punished: over 16 hours of activity a day, over 60,000 steps a day, speeds outside the sport's range. The person sees "Not counted" and why.
4. A session added more than 72 hours after it happened does not count. After lock nothing changes.
5. Requests are signed with [App Attest](https://docs.expo.dev/versions/latest/sdk/app-integrity/) (`@expo/app-integrity`). It does not run in the Simulator and keys do not survive a reinstall, so an unsigned phone still works but its scores are marked for review, not blocked.
6. A friend can report "A score that looks wrong". A person looks; no automatic ban.
7. No prizes. If that ever changes, App Store guideline 5.3 needs official rules in the app and Apple named as not involved.

Limit: a determined person can still fool a sensor. Among friends that is acceptable.

## 5. Data

D1, new tables. Ids are made on the phone; times UTC; days are local `YYYY-MM-DD`.

```sql
CREATE TABLE friendships (a TEXT NOT NULL, b TEXT NOT NULL, since TEXT NOT NULL, PRIMARY KEY (a,b)); -- a < b
CREATE TABLE invites (id TEXT PRIMARY KEY, code_hash TEXT UNIQUE NOT NULL, from_id TEXT NOT NULL, expires_at TEXT NOT NULL, used_by TEXT, cancelled_at TEXT);
CREATE TABLE blocks (by_id TEXT NOT NULL, who_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (by_id,who_id));
CREATE TABLE mutes (by_id TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (by_id,target)); -- person or challenge
CREATE TABLE visibility (owner_id TEXT NOT NULL, viewer_id TEXT NOT NULL DEFAULT '*', stat TEXT NOT NULL, level INTEGER NOT NULL CHECK (level IN (0,1,2)), updated_at TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY (owner_id,viewer_id,stat));
CREATE TABLE crew_prefs (account_id TEXT PRIMARY KEY, paused_at TEXT, tz TEXT NOT NULL, boards INTEGER NOT NULL DEFAULT 0);
CREATE TABLE shared_days (account_id TEXT NOT NULL, day TEXT NOT NULL, stat TEXT NOT NULL, trend TEXT, full TEXT, updated_at TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY (account_id,day,stat));
CREATE TABLE score_days (account_id TEXT NOT NULL, day TEXT NOT NULL, load INTEGER, planned INTEGER, done INTEGER, on_time INTEGER, steps INTEGER, sessions INTEGER, protein_hit INTEGER, flags INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL, PRIMARY KEY (account_id,day));
CREATE TABLE score_weeks (account_id TEXT NOT NULL, week TEXT NOT NULL, usual_load INTEGER, usual_steps INTEGER, out INTEGER NOT NULL DEFAULT 0, locked_at TEXT, PRIMARY KEY (account_id,week));
CREATE TABLE challenges (id TEXT PRIMARY KEY, host_id TEXT NOT NULL, kind TEXT NOT NULL, options TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, state TEXT NOT NULL); -- soon, live, closing, final, ended
CREATE TABLE members (challenge_id TEXT NOT NULL, account_id TEXT NOT NULL, state TEXT NOT NULL, joined_at TEXT, final_score INTEGER, final_place INTEGER, PRIMARY KEY (challenge_id,account_id)); -- asked, in, left, removed
CREATE TABLE nods (from_id TEXT NOT NULL, to_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (from_id,to_id,day));
CREATE TABLE reports (id TEXT PRIMARY KEY, by_id TEXT NOT NULL, about TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL, closed_at TEXT, action TEXT);
CREATE TABLE live_sessions (id TEXT PRIMARY KEY, started_by TEXT NOT NULL, other_id TEXT, state TEXT NOT NULL, started_at TEXT, ended_at TEXT);
CREATE INDEX members_by_account ON members(account_id,state); CREATE INDEX score_days_by_day ON score_days(day);
```

**Enforced on the server, never by hiding things in the app**

1. `level(owner, viewer, stat)` = 0 if blocked either way, not friends, or viewer has no account; else the viewer's own row; else the `*` row; else 0.
2. The answer is built from `trend` at 1 and `full` at 2. A level 1 answer never contains the full field, not even as null.
3. The phone uploads for each stat only up to the highest level anybody has. When the highest level drops, the server erases that column for all days in the same transaction.
4. Lowering a level counts on the next request. Raising it shows the last 7 days, no more.
5. `shared_days` is kept 14 days, `score_days` 13 weeks.
6. Deleting the account deletes all of this and leaves every challenge.
7. The AI coach never reads friends' data (coach lane).

Before Crew is first used the app asks for consent that names what is sent and who can see it (decided), separately from backup.

## 6. Endpoints

Bearer device token, linked account required (403 `sign_in`), JSON. Changes carry `id` and `version`; a stale version gets 409 with the current record (decided).

| Call | Does | Limit |
|---|---|---|
| `POST /v1/crew/invites`, `DELETE /:id` | Make or cancel a link | 10 a day |
| `POST /v1/crew/invites/redeem` `{code, levels}` | Join; levels saved in the same transaction | 10 an hour |
| `GET /v1/crew` | Board, challenges, friends, levels. `ETag`; 304 if unchanged | 1 every 5 s |
| `GET /v1/crew/people/:id` | One friend at your level | |
| `GET /v1/crew/as/:viewer` | What that person gets; `*` for everyone. Feeds the preview | |
| `PUT /v1/crew/visibility/:viewer` `{levels}`, `DELETE` | Set a rule, or go back to everyone's | |
| `PUT /v1/crew/prefs` | Pause, boards, sit out | |
| `PUT /v1/crew/days/:day` | Upload a day, attested | 60 an hour |
| `DELETE /v1/crew/people/:id`, `PUT/DELETE /v1/crew/blocks/:id` | Remove, block, unblock | |
| `POST /v1/crew/challenges`, `/:id/join`, `/:id/leave`, `/:id/invite`, `DELETE /:id/members/:who`, `DELETE /:id` | Challenges | 10 open |
| `PUT/DELETE /v1/crew/nods/:who/:day` | Nod, take back | 50 a day |
| `POST /v1/crew/reports` | Report | 20 a day |
| `POST /v1/live`, `/v1/live/join` `{code}`, `GET /v1/live/:id/socket` | Live sessions | 5 wrong codes, then 15 min |

A blocked or unknown person is always 404, never "blocked".

**Fresh scores: polling, not sockets.** `GET /v1/crew` on open, every 60 s while Crew is on screen, and after your own upload. Scores change a few times a day, so a held connection buys nothing. A cron every 15 minutes closes and locks weeks. 1,000 people opening Crew five times a day for two minutes is about 15,000 requests; the free plan allows [100,000 a day](https://developers.cloudflare.com/workers/platform/limits/). D1's free writes are [100,000 rows a day](https://developers.cloudflare.com/d1/platform/pricing/), and queries [fail past that](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/), so go to the paid plan before opening Crew widely.

## 7. Live sessions: the connection

One Cloudflare Durable Object per session, class `LiveSession`, SQLite storage, [hibernating WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). This is the one place that needs a held connection: two phones must agree on the turn and one clock within a second.

- `wrangler.toml`: a binding `LIVE` and a migration with `new_sqlite_classes = ["LiveSession"]`.
- **Connect.** `POST /v1/live` checks friendship and blocks and returns `{id, code, ticket}`. The ticket works once, for 60 s, and goes in the `Sec-WebSocket-Protocol` header, never in the address. The object keeps `{accountId, side}` with `serializeAttachment`, so it survives hibernation.
- **Truth.** Each phone owns its own workout record (one record each). The object owns only: who is here, lift index, whose turn, clock end time, place, one bar or two, and a copy of the sets sent so far.
- **Messages.** Phone to server, each with `op` (id) and `at`: `set {lift, n, w?, reps, op}`, `unset`, `go`, `more {s:15}`, `byhand {lift, n}`, `move {lift}`, `mode {place, oneBar, hideWeights}`, `break`, `nod`, `finish {who}`, `leave`. Server to phone: `state {rev, …}` in full on connect and after every change (under 4 KB), and `no {op, reason}`.
- **Same op twice** changes nothing, so a phone can resend everything after a gap. `rev` only goes up; a phone ignores an older one.
- **Hidden weights** are dropped by the object before it sends, not by the other phone.
- **Clock.** The object stores `restEndsAt` in server time. Each phone measures its offset at connect (three `time` round trips, middle one) and counts down itself. Nothing is sent every second. No `setInterval` in the object: it would stop it hibernating.
- **Who is here.** The phone sends `ping` every 20 s, answered by `setWebSocketAutoResponse` without waking the object. A closed socket is "No signal" at once. Silence is caught by an alarm: at 45 s without a ping they show as "No signal".
- **Coming back.** Retry after 1, 2, 4, 8, then every 15 s, and at once when the network returns or the app opens. On connect the phone sends its unsent ops in order.
- **Conflict.** A by-hand set is a placeholder. The owner's own set for that lift and number replaces it; if they never confirm by the end, it is dropped from their record and shown as an outline in yours.
- **Phone locked.** iOS suspends the app, so the socket cannot be relied on. The existing workout Live Activity shows the turn and clock. The server updates it with [ActivityKit push](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications.md): priority 10 when it becomes your turn, 5 for the rest, since 5 does not use up the hourly budget. The end-of-rest alert is a local notification, set by the phone, so it works with no signal.
- **End.** Both finished, or alarm after 4 hours, or 30 minutes with nobody connected. The object writes start, end and who to `live_sessions`, then deletes its storage.
- **Two people only** in the first version. The object has no such limit; the turn rule and the screen do.

Tests with `@cloudflare/vitest-pool-workers`: same op twice, reconnect after eviction, by-hand set replaced, hidden weights never in the other side's messages, clock equal on both sides within 1 s, one leaves and the other carries on.

## 8. Notifications

Crew gets at most one a day, inside the person's own cap, which is never above three.

- Kinds, highest first: someone wants to train now, a challenge invite, a final result, a friend joined, nods bundled together. Off by default: nods.
- "Wants to train now" is the only one sent at once. It still uses the day's Crew slot; a second one that day shows in Crew only.
- Morning call, workout and wind-down come first. The phone tells the server each morning whether a slot is free (`crewSlot`), and the server sends only if it is. Otherwise the news waits in Crew.
- Nothing in quiet hours (22:00 to 07:00). Nothing about being passed, being last, losing a place or a missed day, ever.
- No stat or score in the text: guideline 4.5.4 says no sensitive data in a push. "Kai invited you to a challenge", not a number.
- Alerts inside a live session (your turn, rest over) are part of the workout and not counted, like rest alerts today.

## 9. App Store

From the [guidelines](https://developer.apple.com/app-store/review/guidelines/), read December 29, 2026.

| Rule | How it is met |
|---|---|
| 1.2, content from people | The only content is a name and picture. Names pass a word filter when saved. Report and Block are on every friend and challenge and in a live session. Reports go to a person within 24 hours. A contact address is in Settings and on the support page |
| 1.2, no anonymous or random chat | No chat. Links only, no search |
| 5.1.1(v), deletion in the app | Covers all of section 5 |
| 5.1.3, HealthKit data | Shown only to people the person chose, never used for ads or data mining, never kept in iCloud. The consent screen and privacy labels list it |
| 4.5.4, push | Optional, no health data in the text |

## 10. Acceptance checks

1. **Given** Maya's rule is Trends, **when** her phone asks for my page, **then** the answer has no sleep time, set or number anywhere in it.
2. **Given** I lower Sleep for Maya from full to off, **when** she next loads, **then** it is gone, and if nobody else has it the full column is empty in the database.
3. **Given** Everyone is Training and Dev has his own rule, **when** I set Everyone to Trends, **then** Dev's rule is unchanged.
4. **Given** I open What Maya sees, **then** the preview equals what `GET /v1/crew/as/maya` returns.
5. **Given** the section 4 table, **when** the tests run, **then** every row matches.
6. **Given** a swim typed into Apple Health by hand, **when** the day uploads, **then** the score is unchanged and my sheet says Not counted.
7. **Given** two people on 112, **when** the week locks, **then** both are first and the next is third.
8. **Given** I sit the week out, **then** friends see only that, and that week is not in my usual.
9. **Given** a phone that has not synced, **then** it has no place, and if it syncs before the lock its score counts.
10. **Given** I block Sam in a shared challenge, **then** neither sees the other and the rest see both.
11. **Given** I am removed, **then** I see one line and get no push.
12. **Given** no signal, **when** I change a level, **then** it says Waiting for signal, the preview does not change, and it is sent when signal returns.
13. **Given** a live session in the same place at 205 and 185 on a 45 lb bar, **when** I finish, **then** it says each side: take off 35, put on 25.
14. **Given** the other phone is in flight mode, **when** I tap Dev's set is done and he returns having done 5 reps, **then** both phones show 5.
15. **Given** I start early while apart, **then** the other clock is unchanged; **when** I add 15 seconds, **then** both change.
16. **Given** the person who started leaves, **then** the other carries on with nothing lost.
17. **Given** two Crew events in a day, **then** at most one push arrives and never more than the person's own cap in total.
18. **Given** VoiceOver, **then** every board row reads place, name and score, and each level control reads its stat and meaning.
19. **Given** dark or the largest text, **then** nothing is cut or overlaps.

## 11. Settings it adds

| Key | Type | Default | Where |
|---|---|---|---|
| `crew.levels.everyone` | six levels, 0 to 2 | training 2, rest 0 | Crew > What they see |
| `crew.levels.<person>` | same | none | same |
| `crew.paused` | bool | off | same |
| `crew.boards` | effort, days, sleep, steps | all off | your row on the board |
| `crew.mute.<person or challenge>` | bool | off | their menu |
| `crew.notif.nods` | bool | off | Notifications |
| `crew.live.hideWeights` | bool | off | in a live session, remembered |

Settings already has `notif.crew` and a link to Crew sharing; `today.card.crew` stays with the today lane. A figure appears only if that friend turned on Share with Crew; initials otherwise.

## 12. Needs the owner

1. Someone to read reports within 24 hours, and a public contact address.
2. An APNs key on the Apple account, the App Attest capability, and Live Activity push.
3. The paid Cloudflare plan before Crew opens widely.
4. A lawyer's look at the consent text before health data is shown to other people. Some US states have their own consumer health data laws; not checked here.
5. To confirm: weight is never shareable, even with one chosen friend. Built that way.

## 13. Assumptions

- Names, numbers and dates are invented and match the canvas (today is Tuesday, December 22).
- 120%, 30 minutes, 72 hours, 0.7, 225 and 450 are our judgment, not from a study. Watch the first weeks and adjust before launch, not mid week.
- Minutes times effort is weakest for hard intervals ([one study in skiers](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11155691/)). Comparing people only with themselves makes that matter less.
- The pushes, background time and Live Activity behaviour need checking on two real iPhones.
- Friends must both have Telic. Everything in Crew is free unless the owner says otherwise.
