import { emptyD1 } from '../data/d1';
import { stopTheClock, type Phone } from '../data/server';
import { at, edit, push, readAll, removal, twoPhones } from '../data/two-phones';

/**
 * SET-017, on the server. Each changed setting is a record of its own, named by its key. Both phones start from the same
 * two settings, sent at 08:00 as version 1: weight in kilograms and 8 hours 15 minutes of sleep (the default is 8).
 */
const WEIGHT = 'setting:units.weight';
const SLEEP = 'setting:sleep.target';

let first: Phone;
let second: Phone;

beforeEach(async () => {
  stopTheClock();
  const db = emptyD1();
  ({ first, second } = await twoPhones(db));
  await first.answer('training', true, at('07:00'));
  await push(first, edit(WEIGHT, { value: 'kg' }, at('08:00'), 0), edit(SLEEP, { value: 495 }, at('08:00'), 0));
});
afterEach(() => {
  jest.useRealTimers();
});

describe('settings changed on two phones', () => {
  it.each([
    ['the later edit first', [0, 1]],
    ['the earlier edit first', [1, 0]],
  ])('[SET-017] different ones are both kept, with %s to reach the server', async (_, order) => {
    const sent = [
      { phone: first, id: WEIGHT, change: edit(WEIGHT, { value: 'lb' }, at('10:00'), 1) },
      { phone: second, id: SLEEP, change: edit(SLEEP, { value: 510 }, at('09:00'), 1) },
    ];
    for (const { phone, id, change } of order.map((n) => sent[n]!)) {
      expect(await push(phone, change)).toEqual({ accepted: [id], versions: { [id]: 2 }, stale: [], invalid: [] });
    }
    const both = { [WEIGHT]: { value: 'lb' }, [SLEEP]: { value: 510 } };
    expect((await readAll(first)).bodies).toEqual(both);
    expect((await readAll(second)).bodies).toEqual(both);
  });

  it('[SET-017] different ones are both kept when they arrive at the same moment', async () => {
    await Promise.all([
      push(first, edit(WEIGHT, { value: 'lb' }, at('10:00'), 1)),
      push(second, edit(SLEEP, { value: 510 }, at('09:00'), 1)),
    ]);
    expect((await readAll(first)).bodies).toEqual({ [WEIGHT]: { value: 'lb' }, [SLEEP]: { value: 510 } });
  });

  it('[SET-017] the later edit of one key wins, and the other keys of the phone that lost are still taken', async () => {
    await push(first, edit(WEIGHT, { value: 'lb' }, at('10:00'), 1));
    const answer = await push(
      second,
      edit(WEIGHT, { value: 'kg' }, at('09:00'), 1),
      edit(SLEEP, { value: 510 }, at('09:00'), 1),
      edit('setting:time.clock', { value: '24_hour' }, at('09:00'), 0),
    );
    expect([...answer.accepted].sort()).toEqual([SLEEP, 'setting:time.clock']);
    expect(answer.stale).toEqual([{ id: WEIGHT, version: 2, editedAt: at('10:00'), deleted: false, body: { value: 'lb' } }]);
    expect((await readAll(second)).bodies).toEqual({
      [WEIGHT]: { value: 'lb' },
      [SLEEP]: { value: 510 },
      'setting:time.clock': { value: '24_hour' },
    });
  });

  it('[SET-017] one put back to its default stays so when the other phone changes another', async () => {
    // A value equal to its default is not kept: the record is removed.
    await push(first, removal(WEIGHT, at('10:00'), 1));
    await push(second, edit(SLEEP, { value: 510 }, at('11:00'), 1));
    const held = await readAll(second);
    expect(held.deleted).toEqual([WEIGHT]);
    expect(held.bodies).toEqual({ [SLEEP]: { value: 510 } });
  });

  it.each([
    ['one switched off', 'setting:recovery.feel', false],
    ['one set to 0 seconds', 'setting:sport.yoga.sidePause', 0],
  ])('[SET-017] %s is a change like any other', async (_, id, value) => {
    await push(first, edit(id, { value }, at('10:00'), 0));
    await push(second, edit(SLEEP, { value: 510 }, at('09:00'), 1));
    expect((await readAll(second)).bodies).toEqual({ [WEIGHT]: { value: 'kg' }, [SLEEP]: { value: 510 }, [id]: { value } });
  });
});
