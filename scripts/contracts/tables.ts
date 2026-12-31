import fs from 'node:fs';

import type { Release } from '../../src/contracts/common';

/** The server's SQL. What ships is in `server/`, drafts are in `docs/contracts/`. */
export const SERVER_SQL = {
  migrations: 'server/migrations',
  later: 'docs/contracts/db/server/later',
  /** Open Food Facts moves when S3-02 builds the food search. */
  off: ['server/migrations-off', 'docs/contracts/db/server/off'].find((d) => fs.existsSync(d)) ?? 'server/migrations-off',
};
export type SqlDir = keyof typeof SERVER_SQL;
export const sqlFiles = (dir: SqlDir) =>
  fs
    .readdirSync(SERVER_SQL[dir])
    .filter((f) => f.endsWith('.sql'))
    .sort();
export const readSql = (dir: SqlDir, file: string) => fs.readFileSync(`${SERVER_SQL[dir]}/${file}`, 'utf8');

/** What each table is for, how long it is kept, and what it may never hold. A table missing here fails the check. */
export interface TableNote {
  readonly release: Release;
  readonly feature: string;
  readonly holds: string;
  readonly kept: string;
  readonly leaves: string;
}
const n = (release: Release, feature: string, holds: string, kept: string, leaves: string): TableNote => ({
  release,
  feature,
  holds,
  kept,
  leaves,
});

export const PHONE_TABLES: Readonly<Record<string, TableNote>> = {
  records: n(
    'R1',
    'DATA',
    'Every record: food, sessions, sets, plan, goal, coach chat and the rest of the list below',
    'Until the person deletes it. Accepted deletions are removed',
    'Per kind, with the yes it needs',
  ),
  kv: n('R1', 'SET', 'Phone-only settings, small marks such as "asked once"', 'Until deleted', 'Never'),
  consents: n('R1', 'DATA', 'Each yes or no, when, and the wording shown', 'Until the app is erased', 'The answers themselves'),
  food_cache: n('R1', 'FOOD', 'Foods looked up before, for offline use', '90 days since last used', 'Never'),
  notices: n('R1', 'NOTIF', 'What was planned and sent, to hold the daily limit', '14 days', 'Never'),
  opens: n('R1', 'TODAY', 'Which screen was used first, and when, to order Today', '8 weeks, or until Forget is tapped', 'Never'),
  pins: n('R1', 'GYM', 'Where a saved place is', 'With the place. Unnamed ones: 14 days', 'Never'),
  place_choices: n('R1', 'GYM', 'Which of two close places was meant', 'With the places', 'Never'),
  place_cards: n(
    'R1',
    'TODAY',
    'The one-time "show this here?" answer, and how often a card was passed over',
    'Until Forget is tapped',
    'Never',
  ),
  coach_turns: n('R1', 'COACH', 'A message on its way, so none is lost or sent twice', 'Until answered', 'As a coach message'),
  photo_queue: n('R1', 'FOOD', 'Food photos waiting for signal, 5 at most', 'Until read, or 7 days', 'As a food photo'),
  coach_fts: n('R1', 'COACH', 'Word search over the chat', 'With the messages', 'Never'),
  v1_food_entries: n(
    'R1',
    'DATA',
    'The table before release 1, kept so the move can be undone',
    'Dropped one release later',
    'Never',
  ),
  v1_workout_sessions: n('R1', 'DATA', 'Same', 'Same', 'Never'),
  v1_recovery_checks: n('R1', 'DATA', 'Same', 'Same', 'Never'),
  health_uploads: n('R1.1', 'DATA', 'Which days of readings still have to be sent', 'Until sent', 'Never'),
  health_anchors: n('R1.1', 'DATA', 'Where the last read of Apple Health stopped', 'Until access is reset', 'Never'),
  crew_cache: n('R1.1', 'CREW', 'The last Crew page seen, for offline', 'Replaced each time', 'Never'),
  tracks: n('R1.2', 'RUN', 'Where the points file of a recorded route is', 'With its session', 'The file, with the routes yes'),
  last_weights: n('R1.2', 'GYM', 'Last weight per place and machine', 'With the place', 'Never: worked out again from sets'),
  ignored_spots: n('LATER', 'GYM', 'Spots marked "Not a gym"', 'Until deleted', 'Never'),
  place_cells: n('LATER', 'GYM', 'The public place list for squares near the person', '7 days', 'Never'),
  reports_out: n(
    'LATER',
    'GYM',
    'Equipment reports waiting to be sent, with their random key',
    'Until taken back',
    'Without any link to the person',
  ),
};

export const SERVER_TABLES: Readonly<Record<string, TableNote>> = {
  people: n(
    'R1',
    'DATA',
    'One row per person: Apple id if signed in, first name, adult or not',
    'Until deleted. Nameless and unused: 30 days',
    '',
  ),
  devices: n(
    'R1',
    'DATA',
    'Phones and the hash of their token',
    'Until the account is deleted or 18 months unused. Signing out keeps the row, because what was sent before release 1 hangs on it, and puts `ended:` and its id in place of the hash',
    '',
  ),
  records: n(
    'R1',
    'DATA',
    'The backup: one row per record',
    'Until deleted. Deleted rows stay as empty rows until the account is deleted, also after a no, and a removed workout empties its sets too, whenever they were edited',
    '',
  ),
  version_floors: n(
    'R1',
    'DATA',
    'After a no: the highest version that was deleted of each kind, so a new record starts above it. No id, no text',
    'Until the account is deleted',
    '',
  ),
  sync_clock: n('R1', 'DATA', 'One counter that orders every change', 'Always', ''),
  consents: n('R1', 'DATA', 'What each person agreed to', 'Until the account is deleted', ''),
  counts: n(
    'R1',
    'PAY',
    'How often something happened on a day, such as the plan sheet opening. No person, no phone',
    '13 months',
    '',
  ),
  entitlements: n('R1', 'PAY', 'Free or paid, and until when', 'Until the account is deleted', ''),
  hook_events: n('R1', 'PAY', 'RevenueCat events already handled', '90 days', ''),
  usage: n('R1', 'PAY', 'Coach messages, photos and AI spend per period', '13 months', ''),
  counted: n('R1', 'PAY', 'Turn and photo ids already counted', '7 days', ''),
  spend_days: n('R1', 'PAY', "Everyone's AI spend per day", '13 months', ''),
  coach_turns: n(
    'R1',
    'COACH',
    'A turn in progress, its answer for a safe resend, then only its counts',
    'Half-done turn 10 minutes, answer 24 hours, counts 30 days',
    '',
  ),
  coach_refusals: n('R1', 'COACH', 'Changes the rules refused, counted by target', '7 days', ''),
  decision_log: n('R1', 'COACH', "The decision model's answers and certainty. No person, no text", '90 days', ''),
  foods: n(
    'R1',
    'FOOD',
    'Packaged and restaurant foods, from USDA and chains. Plain foods ship inside the app',
    'Replaced by each load',
    '',
  ),
  foods_fts: n('R1', 'FOOD', 'Its word search', 'With foods', ''),
  accounts: n('R1', 'DATA', 'Before release 1. Copied to people', 'Dropped once the new server is proven', ''),
  entries: n('R1', 'DATA', 'Before release 1. Copied to records', 'Dropped once the new server is proven', ''),
  file_keys: n(
    'R1.1',
    'DATA',
    "Each person's file key, wrapped by a server secret",
    'Until heart readings are turned off or the account is deleted',
    '',
  ),
  health_files: n('R1.1', 'DATA', 'One row per file of readings in R2', 'With the file', ''),
  erase_queue: n('R1.1', 'DATA', 'R2 folders to erase. No person', '30 days after done', ''),
  crew_invites: n('R1.1', 'CREW', 'Invites, as a hash', '14 days', ''),
  crew_friends: n('R1.1', 'CREW', 'Who is a friend of whom', 'Until removed', ''),
  crew_blocks: n('R1.1', 'CREW', 'Blocked people', 'Until removed', ''),
  crew_mutes: n('R1.1', 'CREW', 'Friends and challenges that send no notifications', 'Until changed', ''),
  crew_levels: n('R1.1', 'CREW', 'What each friend may see: off, trend or full. "*" is everyone', 'Until changed', ''),
  crew_prefs: n('R1.1', 'CREW', 'Sharing paused, and which boards were joined', 'Until changed', ''),
  crew_days: n('R1.1', 'CREW', 'Shared stats per day, only up to the highest level a friend has', '14 days', ''),
  crew_score_days: n('R1.1', 'CREW', 'What boards and challenges add up', '13 weeks', ''),
  crew_score_weeks: n('R1.1', 'CREW', "A person's usual week, fixed on Monday", '13 weeks', ''),
  crew_challenges: n('R1.1', 'CREW', 'Challenges', '13 weeks after the end', ''),
  crew_members: n('R1.1', 'CREW', 'Who is in a challenge, and how it ended', 'With the challenge', ''),
  crew_nods: n('R1.1', 'CREW', 'Nods', '8 weeks', ''),
  crew_reports: n('R1.1', 'CREW', 'Reports a person at Telic must read', '12 months', ''),
  push_tokens: n('R1.1', 'CREW', 'Where to send notifications', 'Until signed out', ''),
  tracks: n('R1.2', 'RUN', 'One row per points file in R2', 'With its session', ''),
  live_sessions: n('R1.2', 'CREW', 'Finds a live session. The session itself is in a Durable Object', '7 days', ''),
  place_reports: n('LATER', 'GYM', 'Equipment reports with a random key, no person', '90 days', ''),
  place_suggestions: n('LATER', 'GYM', 'Suggested gyms with a random key', '12 months', ''),
  place_flags: n('LATER', 'GYM', 'Reports people say are made up', '12 months', ''),
};
