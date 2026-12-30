import { ENDPOINTS, type Endpoint, type EndpointKey } from '@/contracts/api/endpoints';
import { CONSENTS, type ConsentKind } from '@/contracts/consent';
import { KINDS, RECORDS, syncId, type Kind } from '@/contracts/records';
import { mayLeave } from '@/data/consent';
import { coachMayRead, sentToTelic } from '@/state/consent';
import { EMPTY_LOG, logReducer, syncable, waterOn, type Consents } from '@/state/logStore';

import { answer, at, DAY, drink, aDay } from './a-day';

/**
 * DATA-001: somebody who says no to everything. `mayLeave` is the one question the app asks before a request goes out:
 * with these answers, may this call, with this body, leave the phone?
 */
const ALL = Object.keys(CONSENTS) as ConsentKind[];
const said = (kinds: readonly ConsentKind[], granted: boolean): Consents =>
  Object.fromEntries(kinds.map((kind) => [kind, { granted, at: at('09:00'), wording: '2026-12-30' }]));

const NO_TO_ALL = said(ALL, false);
/** What a sync sends. A kind there is only one of has its own name as its id. */
const sending = (...kinds: Kind[]) => ({
  changes: kinds.map((kind) => ({
    id: syncId(kind, 'single' in RECORDS[kind] ? kind : 'x1'),
    deleted: false,
    body: { id: 'x1' },
  })),
});
const NEED_A_YES = Object.entries<Endpoint>(ENDPOINTS)
  .filter(([, e]) => e.release === 'R1' && e.consent)
  .map(([route]) => route as EndpointKey);

describe('after a no to everything', () => {
  it.each(KINDS)('[DATA-001] no request may hold a %s record', (kind) => {
    expect(mayLeave(NO_TO_ALL, 'POST /v1/entries', sending(kind))).toBe(false);
  });

  it.each(NEED_A_YES)('[DATA-001] %s may not be sent', (route) => {
    expect(mayLeave(NO_TO_ALL, route, {})).toBe(false);
  });

  it.each([
    'GET /v1/foods/search',
    'GET /v1/foods/barcode/{code}',
    'POST /v1/devices',
    'POST /v1/auth/apple',
    'GET /v1/me',
    'GET /v1/entries',
    'PUT /v1/consents',
    'DELETE /v1/me',
  ] as const)('[DATA-001] %s still works, because it holds nothing that was logged', (route) => {
    expect(mayLeave(NO_TO_ALL, route)).toBe(true);
  });

  it('[DATA-001] a day of use is all on the phone, and none of it may be sent', () => {
    const s = aDay(answer(EMPTY_LOG, ALL, false, '07:00'));
    expect(waterOn(s, DAY)).toBeCloseTo(723.176, 3);
    expect(s.food.map((f) => f.id)).toEqual(['oats-1']);
    expect(s.sessions.map((x) => x.id)).toEqual(['legs-1']);
    expect(s.checks.map((c) => c.feel)).toEqual([4]);
    expect(syncable(s)).toEqual([]);
  });

  it.each(KINDS)('[DATA-001] the coach may not be given a %s record', (kind) => {
    expect(coachMayRead(answer(aDay(), ALL, false, '12:00'), kind)).toBe(false);
  });
});

describe('on a new install that was never asked', () => {
  it.each(KINDS)('[DATA-001] no request may hold a %s record', (kind) => {
    expect(mayLeave({}, 'POST /v1/entries', sending(kind))).toBe(false);
  });

  it.each(NEED_A_YES)('[DATA-001] %s may not be sent', (route) => {
    expect(mayLeave({}, route, {})).toBe(false);
  });

  it('[DATA-001] every switch under Sent to Telic is off', () => {
    expect(sentToTelic(EMPTY_LOG).filter((row) => row.on)).toEqual([]);
  });
});

describe('one yes', () => {
  it.each(KINDS)('[DATA-001] to everything else does not let a %s record go', (kind) => {
    const others = ALL.filter((k) => k !== RECORDS[kind].consent);
    expect(mayLeave(said(others, true), 'POST /v1/entries', sending(kind))).toBe(false);
  });

  it.each(KINDS.filter((k) => RECORDS[k].release === 'R1'))('[DATA-001] for its own kind lets a %s record go', (kind) => {
    expect(mayLeave(said([RECORDS[kind].consent], true), 'POST /v1/entries', sending(kind))).toBe(true);
  });

  it('[DATA-001] does not let a request go that also holds something without one', () => {
    const food = said(['food'], true);
    expect(mayLeave(food, 'POST /v1/entries', sending('water', 'food'))).toBe(true);
    expect(mayLeave(food, 'POST /v1/entries', sending('water', 'session'))).toBe(false);
  });

  it('[DATA-001] no longer counts once it was taken back', () => {
    const on = answer(EMPTY_LOG, ['food'], true, '09:00');
    const off = answer(on, ['food'], false, '10:00');
    expect(mayLeave(on.consents, 'POST /v1/entries', sending('water'))).toBe(true);
    expect(mayLeave(off.consents, 'POST /v1/entries', sending('water'))).toBe(false);
    expect(syncable(logReducer(off, drink('late', '11:00')))).toEqual([]);
  });

  it('[DATA-001] for every kind still does not let a record go that this version does not know', () => {
    const body = { changes: [{ id: 'dream:d1', deleted: false, body: { text: 'flying' } }] };
    expect(mayLeave(said(ALL, true), 'POST /v1/entries', body)).toBe(false);
  });
});
