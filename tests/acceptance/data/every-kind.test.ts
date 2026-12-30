import type { ConsentKind } from '@/contracts/consent';

import { emptyD1, type TestD1 } from './d1';
import { sendAsLastBuild } from './last-build';
import { ONE_OF_EACH } from './one-of-each';
import { newSignedInPhone, stopTheClock, type Phone } from './server';
import { at, edit, push, readAll } from './two-phones';

/**
 * Every kind of record that release 1 keeps goes the same way: taken and given back with the yes that covers it, and
 * handed back unkept without it. A yes to something else never counts.
 */
const YESES: ConsentKind[] = ['training', 'food', 'recovery', 'body', 'coach', 'food_photo', 'places'];
const KINDS = ONE_OF_EACH.map((s) => [s.kind, s.yes, s] as const);

let db: TestD1;
let phone: Phone;

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  phone = await newSignedInPhone(db);
});
afterEach(() => {
  jest.useRealTimers();
});

const sayYes = async (kinds: readonly ConsentKind[]) => {
  for (const kind of kinds) await phone.answer(kind, true, at('07:00'));
};

describe('one record of each kind', () => {
  it.each(KINDS)('[DATA-002] %s, with a yes to everything but %s, is handed back and kept nowhere', async (_, yes, sample) => {
    await sayYes(YESES.filter((k) => k !== yes));
    const answer = await push(phone, edit(sample.id, sample.body, at('09:00'), 0));
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: sample.id, reason: 'no_consent' })]);
    expect(db.tablesHolding(sample.mark)).toEqual([]);
  });

  it.each(KINDS)('[DATA-008] %s, with a yes to %s alone, is taken and comes back as it was', async (_, yes, sample) => {
    await sayYes([yes]);
    const answer = await push(phone, edit(sample.id, sample.body, at('09:00'), 0));
    expect(answer).toMatchObject({ accepted: [sample.id], invalid: [] });
    expect((await readAll(phone)).bodies).toEqual({ [sample.id]: sample.body });
  });
});

describe('a whole workout from the last build, without a yes to training', () => {
  const water = ONE_OF_EACH.find((s) => s.kind === 'water')!;
  const workout = {
    id: 'w9',
    kind: 'lift',
    title: 'Legs without a yes',
    day: '2026-12-30',
    startedAt: at('07:00'),
    endedAt: at('07:50'),
    run: null,
    mobility: null,
    notes: '',
    exercises: [{ name: 'Sandbag carry', sets: [{ weightKg: 61.25, reps: 40, done: true }] }],
  };

  it('[DATA-002] is handed back under its own id, and neither it nor its sets are kept', async () => {
    await sayYes(['food']);
    const answer = await sendAsLastBuild(phone, { 'session:w9': workout, [water.id]: water.body });
    expect(answer.accepted).toEqual([water.id]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'session:w9', reason: 'no_consent' })]);
    expect(db.tablesHolding('Legs without a yes')).toEqual([]);
    expect(db.tablesHolding('61.25')).toEqual([]);
  });
});
