import { z } from 'zod';

import { ENDPOINTS, type Endpoint } from '@/contracts/api/endpoints';
import { PushResponse } from '@/contracts/api/payloads';
import { CONSENTS, type ConsentKind } from '@/contracts/consent';
import { checkBody, RECORDS, type BodyOf, type RecordKind } from '@/contracts/records';
import { SETTINGS } from '@/contracts/settings';
import { makeChoice } from '@/domain/today';

import { emptyD1, type TestD1 } from '../data/d1';
import { newSignedInPhone, NOW, stopTheClock, type Phone } from '../data/server';
import { aDay, HABIT, HOME, THE_WALL } from './day';

/**
 * TODAY-011, as far as the rules of Today reach: what they write to the log that is backed up, and what a request of this release
 * has room for. The other half is listening to a phone for a day of use with a real history and real pins on it. It can only be
 * written once the app stores them, which is not part of S4-03.
 */
const R1 = <T extends { release: string }>(all: Record<string, T>) => Object.entries(all).filter(([, x]) => x.release === 'R1');
/** Every name of a field in a shape, at any depth. */
const fields = (schema: z.ZodType): string[] => {
  const walk = (x: unknown): string[] =>
    x && typeof x === 'object'
      ? Object.entries(x).flatMap(([key, v]) => [...(key === 'properties' ? Object.keys(v as object) : []), ...walk(v)])
      : [];
  return walk(z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' }));
};
const WHERE_OR_WHEN =
  /^(lat|latitude|lon|lng|long|longitude|coords?|coordinates|geohash|cell|radiusM?|radius_m|pins?|placeId|place_id|opens?|openedAt|dayKind|day_kind|screens?|ignored)$/i;

describe('what the rules of Today hand to the log', () => {
  const CHANGES = [{ pick: 'lighter' }, { pick: 'mobility' }, { routineId: 'lower' }, { skipped: true }] as const;

  it.each(CHANGES)('[TODAY-011] a choice says nothing about where it was made or what was opened before: %j', (change) => {
    const opens = HABIT.map((o) => ({ ...o, placeId: THE_WALL.id }));
    const placeCards = [{ placeId: HOME.id, card: 'recovery', answer: 'yes', ignored: 2, at: NOW } as const];
    const known = aDay({ opens, place: { ...THE_WALL, name: 'Granite Hall' }, placeCards });
    const choice = makeChoice(known, change);
    expect(choice).toEqual(makeChoice(aDay(), change));
    expect(Object.keys(choice).sort()).toEqual(['day', 'pick', 'plannedId', 'routineId', 'skipped', 'sportId']);
  });
});

describe('a request of this release', () => {
  it.each(R1<Endpoint>(ENDPOINTS))('[TODAY-011] %s has no field for a history, a place or coordinates', (_, e) => {
    const all = [e.body, e.query, e.params].flatMap((schema) => (schema ? fields(schema) : []));
    expect(all.filter((name) => WHERE_OR_WHEN.test(name))).toEqual([]);
  });

  it.each(R1<RecordKind>(RECORDS))('[TODAY-011] a %s record has none either', (_, kind) => {
    expect(fields(kind.schema).filter((name) => WHERE_OR_WHEN.test(name))).toEqual([]);
  });

  it('[TODAY-011] learning and places are switches of this phone, and are not backed up', () => {
    expect([SETTINGS['today.learn'].scope, SETTINGS['today.place'].scope]).toEqual(['phone', 'phone']);
  });
});

describe('a phone that sends it by mistake', () => {
  let db: TestD1;
  let phone: Phone;
  beforeEach(async () => {
    stopTheClock();
    db = emptyD1();
    phone = await newSignedInPhone(db);
    const yes = R1(CONSENTS).map(([kind]) => kind as ConsentKind);
    for (const kind of yes.filter((k) => k !== 'places')) await phone.answer(kind, true, NOW);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  /** Well formed, so that its shape is not why it is refused. */
  const GYM: BodyOf<'gym'> = {
    id: 'wall-1',
    name: 'Granite Hall',
    kind: 'wall',
    listedId: null,
    unit: 'lb',
    usual: true,
    visitingUntil: null,
    facts: { len: null, lap: null, grade: 'v' },
    bars: { barbell: 0, trap: 0, ez: 0 },
    plates: [],
    dumbbells: null,
    pieces: [],
    spotPlates: [],
  };
  it.each([
    ['an open', 'opens:1', { ...HABIT[0], note: 'Granite Hall' }],
    ['an open under another name', 'screen_open:1', { ...HABIT[0], note: 'Granite Hall' }],
    ['a pin', 'pins:wall-1', { placeId: 'wall-1', lat: 1.25, lon: 2.5, radiusM: 150, note: 'Granite Hall' }],
    ['an answer about a place', 'place_cards:wall-1', { placeId: 'wall-1', card: 'recovery', note: 'Granite Hall' }],
  ])('[TODAY-011] is not listened to, and nothing is kept: %s', async (_, id, body) => {
    const change = { id, deleted: false, editedAt: NOW, baseVersion: 0, body };
    const answer = await phone.send('POST', '/v1/entries', { changes: [change] });
    if (answer.status === 200) expect(PushResponse.parse(answer.body).accepted).toEqual([]);
    else expect(answer.status).toBe(400);
    expect(db.tablesHolding('Granite Hall')).toEqual([]);
  });

  it('[TODAY-011] the name of a place is handed back without the yes for places, and nothing is kept', async () => {
    expect(checkBody('gym', GYM)).toEqual({ ok: true });
    const change = { id: 'gym:wall-1', deleted: false, editedAt: NOW, baseVersion: 0, body: GYM };
    const { body } = await phone.send('POST', '/v1/entries', { changes: [change] });
    const { accepted, invalid } = PushResponse.parse(body);
    expect([accepted, invalid?.map((x) => x.id)]).toEqual([[], ['gym:wall-1']]);
    expect(db.tablesHolding('Granite Hall')).toEqual([]);
  });
});
