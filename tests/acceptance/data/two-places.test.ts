import { ApiError } from '@/contracts/api/errors';

import { emptyD1, type TestD1 } from './d1';
import { ask, newPhone, stopTheClock, type Phone } from './server';
import { at, edit, push, readAll, readSince, removal, somebodyElse, twoPhones } from './two-phones';

/**
 * DATA-009, on the server. A person has two phones. Both hold the same workout, sent at 08:00 as version 1: a session
 * and three sets. Then the two phones change things without having heard from each other.
 */
const SESSION = 'session:w1';
const SQUAT_1 = 'set:w1.squat.0';
const SQUAT_2 = 'set:w1.squat.1';
const SQUAT_3 = 'set:w1.squat.2';

const workout = {
  id: 'w1',
  kind: 'lift',
  title: 'Legs',
  day: '2026-12-30',
  startedAt: at('07:00'),
  endedAt: at('07:50'),
  run: null,
  mobility: null,
  notes: '',
  exercises: [{ key: 'squat', name: 'Back squat' }],
};
const squat = (order: number, weightKg: number, reps = 5) => ({
  id: `w1.squat.${order}`,
  sessionId: 'w1',
  exerciseKey: 'squat',
  order,
  weightKg,
  reps,
  done: true,
});

let db: TestD1;
let first: Phone;
let second: Phone;

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  ({ first, second } = await twoPhones(db));
  await first.answer('training', true, at('07:00'));
  await push(
    first,
    edit(SESSION, workout, at('08:00'), 0),
    edit(SQUAT_1, squat(0, 100), at('08:00'), 0),
    edit(SQUAT_2, squat(1, 100), at('08:00'), 0),
    edit(SQUAT_3, squat(2, 100), at('08:00'), 0),
  );
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the same set changed on two phones', () => {
  it('[DATA-009] the later edit wins when it arrives last', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    const answer = await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    expect(answer).toEqual({ accepted: [SQUAT_1], versions: { [SQUAT_1]: 3 }, stale: [], invalid: [] });
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(squat(0, 110));
  });

  it('[DATA-009] the later edit still stands when the older one arrives last', async () => {
    await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    const held = await readAll(first);
    expect(held.bodies[SQUAT_1]).toEqual(squat(0, 110));
    expect(held.versions[SQUAT_1]).toBe(2);
  });

  it('[DATA-009] the older edit is refused, and the answer brings the one that won', async () => {
    await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    const answer = await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    expect(answer.accepted).toEqual([]);
    expect(answer.stale).toEqual([{ id: SQUAT_1, version: 2, editedAt: at('10:00'), deleted: false, body: squat(0, 110) }]);
  });

  it.each([
    ['the older edit is sent first', ['09:00', '10:00']],
    ['the later edit is sent first', ['10:00', '09:00']],
  ])('[DATA-009] the later edit wins when both arrive at the same moment and %s', async (_, clocks) => {
    const weight = (clock: string) => (clock === '10:00' ? 110 : 105);
    const phones = [first, second];
    await Promise.all(clocks.map((c, i) => push(phones[i]!, edit(SQUAT_1, squat(0, weight(c)), at(c), 1))));
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(squat(0, 110));
  });

  it('[DATA-009] an edit made after reading the newest version counts, even if that phone’s clock runs behind', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('12:00'), 1));
    const answer = await push(second, edit(SQUAT_1, squat(0, 110), at('09:00'), 2));
    expect(answer.accepted).toEqual([SQUAT_1]);
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(squat(0, 110));
  });

  it('[DATA-009] a phone whose clock is years ahead does not win over a later edit', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), '2031-01-01T00:00:00.000Z', 1));
    jest.setSystemTime(new Date(at('20:00')));
    const answer = await push(second, edit(SQUAT_1, squat(0, 110), at('19:00'), 1));
    expect(answer.accepted).toEqual([SQUAT_1]);
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(squat(0, 110));
  });

  it('[DATA-009] an app too old to say when it was edited counts as edited on arrival', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    const answer = await push(second, { id: SQUAT_1, deleted: false, body: squat(0, 110) });
    expect(answer.accepted).toEqual([SQUAT_1]);
    const late = await push(first, edit(SQUAT_1, squat(0, 115), at('17:59'), 2));
    expect(late.stale).toEqual([expect.objectContaining({ id: SQUAT_1, editedAt: at('18:00'), body: squat(0, 110) })]);
  });

  it('[DATA-009] the same edit sent again, because the answer was lost, is taken once', async () => {
    const change = edit(SQUAT_1, squat(0, 105), at('09:00'), 1);
    await push(first, change);
    const again = await push(first, change);
    expect(again).toEqual({ accepted: [SQUAT_1], versions: { [SQUAT_1]: 2 }, stale: [], invalid: [] });
    expect((await readAll(first)).versions[SQUAT_1]).toBe(2);
  });

  it('[DATA-009] the edit that wins is kept whole, with a field only a newer app knows', async () => {
    const newer = { ...squat(0, 110), fromALaterApp: { tempo: '3-1-1' } };
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    await push(second, edit(SQUAT_1, newer, at('10:00'), 1));
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(newer);
  });
});

describe('a set removed on one phone and changed on the other', () => {
  it('[DATA-009] stays removed when it was removed last', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    await push(second, removal(SQUAT_1, at('10:00'), 1));
    const held = await readAll(first);
    expect(held.deleted).toEqual([SQUAT_1]);
    expect(Object.keys(held.bodies).sort()).toEqual([SESSION, SQUAT_2, SQUAT_3]);
  });

  it('[DATA-009] is not brought back by an older edit', async () => {
    await push(second, removal(SQUAT_1, at('10:00'), 1));
    const answer = await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    expect(answer.stale).toEqual([{ id: SQUAT_1, version: 2, editedAt: at('10:00'), deleted: true, body: null }]);
    expect((await readAll(first)).deleted).toEqual([SQUAT_1]);
  });

  it('[DATA-009] stays when it was changed after it was removed', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('10:00'), 1));
    const answer = await push(second, removal(SQUAT_1, at('09:00'), 1));
    expect(answer.stale).toEqual([expect.objectContaining({ id: SQUAT_1, deleted: false, body: squat(0, 105) })]);
    expect((await readAll(second)).bodies[SQUAT_1]).toEqual(squat(0, 105));
  });
});

describe('the rest of the workout', () => {
  it('[DATA-009] is untouched when one set is changed in two places', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1));
    await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    const { bodies, versions } = await readAll(first);
    expect(bodies).toEqual({ [SESSION]: workout, [SQUAT_1]: squat(0, 110), [SQUAT_2]: squat(1, 100), [SQUAT_3]: squat(2, 100) });
    expect(versions).toEqual({ [SESSION]: 1, [SQUAT_1]: 3, [SQUAT_2]: 1, [SQUAT_3]: 1 });
  });

  it('[DATA-009] keeps what each phone changed when they changed different sets', async () => {
    await push(first, edit(SQUAT_1, squat(0, 105), at('10:00'), 1));
    const answer = await push(second, edit(SQUAT_2, squat(1, 90), at('09:00'), 1));
    expect(answer.accepted).toEqual([SQUAT_2]);
    const { bodies } = await readAll(first);
    expect(bodies[SQUAT_1]).toEqual(squat(0, 105));
    expect(bodies[SQUAT_2]).toEqual(squat(1, 90));
  });

  it('[DATA-009] is taken when only one set of what a phone sends is too old', async () => {
    await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    const answer = await push(first, edit(SQUAT_1, squat(0, 105), at('09:00'), 1), edit(SQUAT_2, squat(1, 105), at('09:00'), 1));
    expect(answer.accepted).toEqual([SQUAT_2]);
    expect(answer.stale.map((s) => s.id)).toEqual([SQUAT_1]);
    expect((await readAll(first)).bodies[SQUAT_2]).toEqual(squat(1, 105));
  });

  it('[DATA-009] is taken when a phone sends 500 changes at once and one of them is too old', async () => {
    const ids = Array.from({ length: 500 }, (_, i) => `set:big.${i}`);
    const set = (i: number, weightKg: number) => ({ ...squat(i, weightKg), id: `big.${i}`, sessionId: 'big' });
    await push(first, ...ids.map((id, i) => edit(id, set(i, 60), at('09:00'), 0)));
    await push(first, edit('set:big.250', set(250, 70), at('11:00'), 1));
    const answer = await push(second, ...ids.map((id, i) => edit(id, set(i, 65), at('10:00'), 1)));
    expect(answer.stale.map((s) => s.id)).toEqual(['set:big.250']);
    expect([...answer.accepted].sort()).toEqual(ids.filter((id) => id !== 'set:big.250').sort());
  });
});

describe('a phone that asks again from where it stopped reading', () => {
  it('[DATA-009] gets an older edit and a removal that arrived since, and nothing it already has', async () => {
    await push(second, edit(SQUAT_1, squat(0, 110), at('10:00'), 1));
    const { cursor } = await readAll(second);
    // The first phone was offline, so its changes arrive now, with edit times from before what the second has read.
    await push(first, edit(SQUAT_2, squat(1, 90), at('09:00'), 1), removal(SQUAT_3, at('09:05'), 1));
    const since = await readSince(second, cursor);
    expect(since.bodies).toEqual({ [SQUAT_2]: squat(1, 90) });
    expect(since.deleted).toEqual([SQUAT_3]);
  });

  it('[DATA-009] gets nothing when nothing changed', async () => {
    const { cursor } = await readAll(second);
    const since = await readSince(second, cursor);
    expect([since.bodies, since.deleted]).toEqual([{}, []]);
  });
});

describe('whose set it is', () => {
  it('[DATA-009] a later edit by another person never touches it, even with the same id', async () => {
    const stranger = await somebodyElse(db);
    await stranger.answer('training', true, at('07:00'));
    await push(stranger, edit(SQUAT_1, squat(0, 40), at('17:00'), 1));
    expect((await readAll(first)).bodies[SQUAT_1]).toEqual(squat(0, 100));
    expect((await readAll(stranger)).bodies).toEqual({ [SQUAT_1]: squat(0, 40) });
  });

  it('[DATA-009] a phone nobody has signed in on is refused, and nothing it sends is kept', async () => {
    const nobody = await newPhone(db);
    await nobody.answer('training', true, at('07:00'));
    const answer = await nobody.send('POST', '/v1/entries', { changes: [edit('set:nobody.0', squat(0, 40), at('09:00'), 0)] });
    expect(answer.status).toBe(401);
    expect(ApiError.parse(answer.body).error).toBe('unauthorized');
    expect(db.tablesHolding('nobody.0')).toEqual([]);
  });

  it('[DATA-009] a call without a token is refused, and nothing it sends is kept', async () => {
    const answer = await ask(db, 'POST', '/v1/entries', { changes: [edit('set:nobody.0', squat(0, 40), at('09:00'), 0)] });
    expect(answer.status).toBe(401);
    expect(ApiError.parse(answer.body).error).toBe('unauthorized');
    expect(db.tablesHolding('nobody.0')).toEqual([]);
  });

  it.each(['/v1/entries', '/v1/entries?since=0&limit=500'])(
    '[DATA-009] a phone nobody has signed in on may not read with %s',
    async (path) => {
      const answer = await (await newPhone(db)).send('GET', path);
      expect(answer.status).toBe(401);
      expect(ApiError.parse(answer.body).error).toBe('unauthorized');
    },
  );

  it('[DATA-009] a call without a token may not read', async () => {
    const answer = await ask(db, 'GET', '/v1/entries');
    expect(answer.status).toBe(401);
    expect(ApiError.parse(answer.body).error).toBe('unauthorized');
  });
});
