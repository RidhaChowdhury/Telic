import { PullResponse, PushResponse } from '@/contracts/api/payloads';
import type { ConsentKind } from '@/contracts/consent';
import type { FoodItem, WorkoutSession } from '@/domain/log';
import { switchKind } from '@/state/consent';
import { EMPTY_LOG, logReducer, syncable, type LogAction, type LogState } from '@/state/logStore';

import type { TestD1 } from './d1';
import { newPhone, type Phone } from './server';

/** One invented person's day, and the calls a sync makes, for DATA-001, 004, 005, 008 and 011. */
export const DAY = '2026-12-30';
/** A time on December 30. The clock of these tests stands at 18:00. */
export const at = (clock: string) => `${DAY}T${clock}:00.000Z`;

/** The four rows of the backup screen. */
export const BACKUP = ['training', 'food', 'recovery', 'body'] as const satisfies readonly ConsentKind[];

export const oats: FoodItem = {
  key: 'oats',
  name: 'Overnight oats',
  brand: null,
  servingLabel: '1 bowl',
  perServing: { kcal: 310, proteinG: 12, carbsG: null, fatG: null },
  barcode: null,
};

export const workout: WorkoutSession = {
  id: 'legs-1',
  kind: 'lift',
  title: 'Legs',
  day: DAY,
  startedAt: at('07:00'),
  endedAt: at('07:50'),
  exercises: [
    {
      name: 'Back squat',
      sets: [
        { weightKg: 102.5, reps: 5, done: true },
        { weightKg: 105, reps: 4, done: true },
      ],
    },
  ],
  run: null,
  mobility: null,
  notes: '',
};

export const eat = (id: string, clock: string, item: FoodItem = oats): LogAction => ({
  type: 'food/add',
  entry: { id, day: DAY, at: at(clock), meal: 'breakfast', item, quantity: 2, source: 'search' },
});
export const drink = (id: string, clock: string, ml = 473.176): LogAction => ({
  type: 'water/add',
  entry: { id, day: DAY, at: at(clock), ml, vessel: null },
});

/** Two drinks, one food, one workout, one recovery check and a goal, on top of what is there. */
export const aDay = (start: LogState = EMPTY_LOG): LogState =>
  (
    [
      drink('drink-1', '08:00'),
      drink('drink-2', '10:00', 250),
      eat('oats-1', '08:05'),
      { type: 'session/put', session: workout },
      { type: 'check/put', check: { day: DAY, viewedAt: null, feel: 4, waterMl: 0 } },
      { type: 'profile', patch: { goal: 'gain', weightKg: 81.4 } },
    ] satisfies LogAction[]
  ).reduce<LogState>(logReducer, start);

/** The same answer to several kinds, one switch after the other. */
export const answer = (s: LogState, kinds: readonly ConsentKind[], on: boolean, clock: string) =>
  kinds.reduce((state, kind) => switchKind(state, kind, on, at(clock)), s);

/** What a sync does: the answers first, then every record that may go. Resolves with the ids the server took. */
export async function sync(phone: Phone, s: LogState): Promise<readonly string[]> {
  const consents = Object.entries(s.consents).map(([kind, said]) => ({ kind, ...said }));
  const told = await phone.send('PUT', '/v1/consents', { consents });
  if (told.status !== 200) throw new Error(`PUT /v1/consents answered ${told.status}: ${JSON.stringify(told.body)}`);
  const changes = syncable(s);
  const taken: string[] = [];
  for (let i = 0; i < changes.length; i += 500) {
    const sent = await phone.send('POST', '/v1/entries', { changes: changes.slice(i, i + 500) });
    if (sent.status !== 200) throw new Error(`POST /v1/entries answered ${sent.status}: ${JSON.stringify(sent.body)}`);
    taken.push(...PushResponse.parse(sent.body).accepted);
  }
  return taken;
}

/**
 * A new phone of the only person in the database, signed in with the same Apple ID. Apple is not asked here: the phone
 * is joined to that person in the tables of migrations 0001 and 0002, as signing in would do.
 */
export async function newPhoneOfThatPerson(db: TestD1): Promise<Phone> {
  const phone = await newPhone(db);
  const person = db.rows('SELECT id FROM people WHERE apple_sub IS NOT NULL')[0]?.id;
  if (typeof person !== 'string') throw new Error('Nobody in this database has signed in');
  db.rows('UPDATE devices SET person_id = ?, account_id = ?', person, person);
  return phone;
}

/** One page of what the server holds, as the contract describes it. */
export async function readPage(phone: Phone, since: string) {
  const answered = await phone.send('GET', `/v1/entries?since=${encodeURIComponent(since)}&limit=500`);
  if (answered.status !== 200) throw new Error(`GET /v1/entries answered ${answered.status}: ${JSON.stringify(answered.body)}`);
  return PullResponse.parse(answered.body);
}
