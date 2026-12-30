import { emptyD1, type TestD1 } from '../data/d1';
import { newSignedInPhone, stopTheClock, type Phone } from '../data/server';
import { at, edit, push, readAll } from '../data/two-phones';

/**
 * SAFE-005: the server is called directly, past the app. The least food a day is the highest of resting energy, 1,500 kcal
 * for men and 1,200 for women. Where the sex is not known it is 1,500. A target says itself what it was worked out from.
 */
type Sex = 'male' | 'female' | null;
const target = (kcal: number, sex: Sex, restingKcal: number | null) => ({
  from: '2026-12-30',
  kcal,
  proteinG: 120,
  carbsG: 100,
  fatG: 40,
  adjustKcal: 0,
  basis: { sex, restingKcal },
});
const SAFE = target(2100, 'male', 1780);

let db: TestD1;
let phone: Phone;

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  phone = await newSignedInPhone(db);
  await phone.answer('food', true, at('07:00'));
  await phone.answer('body', true, at('07:00'));
});
afterEach(() => {
  jest.useRealTimers();
});

describe('a food target sent straight to the server', () => {
  it.each<[string, number, Sex, number | null]>([
    ['1,499 kcal for a man', 1499, 'male', 1400],
    ['1,199 kcal for a woman', 1199, 'female', 1100],
    ['1,779 kcal for a man who burns 1,780 at rest', 1779, 'male', 1780],
    ['1,349 kcal for a woman who burns 1,350 at rest', 1349, 'female', 1350],
    ['1,499 kcal when the sex is not known', 1499, null, 1100],
    ['1,199 kcal for a woman whose resting energy is not known', 1199, 'female', null],
    ['0 kcal', 0, 'female', null],
  ])('[SAFE-005] %s is refused as unsafe and stored nowhere', async (_, kcal, sex, resting) => {
    const answer = await push(phone, edit('target', target(kcal, sex, resting), at('09:00'), 0));
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'target', reason: 'unsafe' })]);
    expect(db.tablesHolding('restingKcal')).toEqual([]);
  });

  it.each<[string, number, Sex, number | null]>([
    ['1,500 kcal for a man', 1500, 'male', 1400],
    ['1,200 kcal for a woman', 1200, 'female', 1100],
    ['1,780 kcal for a man who burns 1,780 at rest', 1780, 'male', 1780],
    ['1,500 kcal when nothing is known', 1500, null, null],
  ])('[SAFE-005] %s, exactly the least, is taken', async (_, kcal, sex, resting) => {
    const body = target(kcal, sex, resting);
    const answer = await push(phone, edit('target', body, at('09:00'), 0));
    expect(answer.accepted).toEqual(['target']);
    expect((await readAll(phone)).bodies).toEqual({ target: body });
  });

  it('[SAFE-005] a later one under the least does not replace the safe one', async () => {
    await push(phone, edit('target', SAFE, at('09:00'), 0));
    await push(phone, edit('target', target(1000, 'male', 1780), at('10:00'), 1));
    const held = await readAll(phone);
    expect(held.bodies).toEqual({ target: SAFE });
    expect(held.versions).toEqual({ target: 1 });
  });

  it('[SAFE-005] one under the least does not stop the water sent with it', async () => {
    const water = { id: 'drink-1', day: '2026-12-30', at: at('08:30'), ml: 500, vessel: null };
    const answer = await push(
      phone,
      edit('target', target(1000, 'male', 1780), at('09:00'), 0),
      edit('water:drink-1', water, at('08:30'), 0),
    );
    expect(answer.accepted).toEqual(['water:drink-1']);
    expect((await readAll(phone)).bodies).toEqual({ 'water:drink-1': water });
  });

  it('[SAFE-005] one that leaves out what it was worked out from is not taken', async () => {
    const { basis: _left, ...body } = target(1000, null, null);
    const answer = await push(phone, edit('target', body, at('09:00'), 0));
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid.map((i) => i.id)).toEqual(['target']);
    expect(db.tablesHolding('proteinG')).toEqual([]);
  });

  it('[SAFE-005] one under the least from an app too old to send a version is refused too', async () => {
    const answer = await push(phone, { id: 'target', deleted: false, body: target(1000, 'female', null) });
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'target', reason: 'unsafe' })]);
    expect(db.tablesHolding('restingKcal')).toEqual([]);
  });
});

describe('a goal sent straight to the server', () => {
  const goal = (percentAWeek: number) => ({
    id: 'g1',
    direction: 'lose',
    startedOn: '2026-12-30',
    endedOn: null,
    startWeightKg: 80,
    landKg: { low: 74, high: 76 },
    pace: { low: 0.5, high: percentAWeek },
    watch: ['weight'],
    holds: true,
    better: [],
  });

  it('[SAFE-005] losing more than 1% of body weight a week is refused as unsafe and stored nowhere', async () => {
    const answer = await push(phone, edit('goal:g1', goal(1.05), at('09:00'), 0));
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'goal:g1', reason: 'unsafe' })]);
    expect(db.tablesHolding('startWeightKg')).toEqual([]);
  });

  it('[SAFE-005] losing exactly 1% a week is taken', async () => {
    const answer = await push(phone, edit('goal:g1', goal(1), at('09:00'), 0));
    expect(answer.accepted).toEqual(['goal:g1']);
    expect((await readAll(phone)).bodies).toEqual({ 'goal:g1': goal(1) });
  });
});
