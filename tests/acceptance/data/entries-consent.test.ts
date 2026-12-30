import { PushResponse } from '@/contracts/api/payloads';

import { emptyD1, type TestD1 } from './d1';
import { newSignedInPhone, stopTheClock, type Phone } from './server';

/** DATA-002, on the server: nothing is kept before the yes, even if a phone sends it by mistake. */
const MORNING = '2026-12-30T09:00:00.000Z';
const NOON = '2026-12-30T12:00:00.000Z';
const DRINK = {
  id: 'water:drink-1',
  deleted: false,
  editedAt: '2026-12-30T13:00:00.000Z',
  baseVersion: 0,
  body: { id: 'drink-1', day: '2026-12-30', at: '2026-12-30T13:00:00.000Z', ml: 473.176, vessel: null },
};

let db: TestD1;
let phone: Phone;

const push = async () => {
  const answer = await phone.send('POST', '/v1/entries', { changes: [DRINK] });
  expect(answer.status).toBe(200);
  return PushResponse.parse(answer.body);
};

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  phone = await newSignedInPhone(db);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('water sent to the server', () => {
  it('[DATA-002] is handed back as no_consent when backup was never asked', async () => {
    const answer = await push();
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'water:drink-1', reason: 'no_consent' })]);
  });

  it('[DATA-002] is stored nowhere when backup was never asked', async () => {
    await push();
    expect(db.tablesHolding('drink-1')).toEqual([]);
  });

  it('[DATA-002] is stored nowhere after a no', async () => {
    await phone.answer('food', false, MORNING);
    const answer = await push();
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'water:drink-1', reason: 'no_consent' })]);
    expect(db.tablesHolding('drink-1')).toEqual([]);
  });

  it('[DATA-002] is stored nowhere after a yes that was taken back', async () => {
    await phone.answer('food', true, MORNING);
    await phone.answer('food', false, NOON);
    const answer = await push();
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'water:drink-1', reason: 'no_consent' })]);
    expect(db.tablesHolding('drink-1')).toEqual([]);
  });

  it('[DATA-002] is stored nowhere with a yes to other kinds only', async () => {
    for (const kind of ['training', 'recovery', 'body', 'coach'] as const) await phone.answer(kind, true, MORNING);
    const answer = await push();
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'water:drink-1', reason: 'no_consent' })]);
    expect(db.tablesHolding('drink-1')).toEqual([]);
  });

  it('[DATA-002] is taken and stored after a yes for food and water', async () => {
    await phone.answer('food', true, MORNING);
    const answer = await push();
    expect(answer.accepted).toEqual(['water:drink-1']);
    expect(answer.invalid ?? []).toEqual([]);
    expect(db.tablesHolding('drink-1')).not.toEqual([]);
  });
});
