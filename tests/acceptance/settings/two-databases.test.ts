import { heldBy, setClock, settle, twoPhones, type Phone } from '../data/app';
import { emptyD1 } from '../data/d1';
import { stopTheClock } from '../data/server';

/**
 * SET-017, on the phones. The server's half is in two-phones.test.ts. Each changed setting is a record of its own, named
 * by its key (docs/SCHEMA.md, section 10). Both phones start with weight in kilograms and 8 hours 15 minutes of sleep.
 * There is no settings screen that writes these records yet, so the test writes them where the screen will.
 */
const at = (clock: string) => `2026-12-30T${clock}:00.000Z`;

let first: Phone;
let second: Phone;

beforeEach(async () => {
  stopTheClock();
  setClock(at('06:00'));
  ({ first, second } = await twoPhones(emptyD1()));
  setClock(at('08:00'));
  await first.sets('units.weight', 'kg');
  await first.sets('sleep.target', 495);
  await settle(first, second);
});
afterEach(() => {
  jest.useRealTimers();
});

async function sets(phone: Phone, clock: string, key: string, value: Parameters<Phone['sets']>[1]) {
  setClock(at(clock));
  await phone.sets(key, value);
}

const settings = (phone: Phone) =>
  Object.fromEntries(phone.records('setting').map((r) => [r.id, r.deleted ? 'removed' : (r.body as { value: unknown }).value]));

async function expectBoth(expected: Record<string, unknown>) {
  expect(settings(first)).toEqual(expected);
  expect(settings(second)).toEqual(expected);
  expect(heldBy(first)).toEqual(heldBy(second));
  expect([first.waiting(), second.waiting()]).toEqual([[], []]);
}

describe('settings changed on two phones', () => {
  it('[SET-017] what was set on one phone is on the other after both synced', async () => {
    await expectBoth({ 'units.weight': 'kg', 'sleep.target': 495 });
  });

  it.each([
    ['the phone with the later edit', [0, 1]],
    ['the phone with the earlier edit', [1, 0]],
  ])('[SET-017] different ones are both kept on both phones, when %s syncs first', async (_, order) => {
    await sets(second, '09:00', 'sleep.target', 510);
    await sets(first, '10:00', 'units.weight', 'lb');
    setClock(at('11:00'));
    await settle(...order.map((i) => [first, second][i]!));
    await expectBoth({ 'units.weight': 'lb', 'sleep.target': 510 });
  });

  it('[SET-017] of one setting the later edit is on both, and the other settings of the phone that lost are kept', async () => {
    await sets(second, '09:00', 'units.weight', 'lb');
    await sets(second, '09:00', 'time.clock', '24_hour');
    await sets(first, '10:00', 'units.weight', 'kg');
    setClock(at('11:00'));
    await settle(first, second);
    await expectBoth({ 'units.weight': 'kg', 'sleep.target': 495, 'time.clock': '24_hour' });
  });

  it('[SET-017] one put back to its default is gone from both, and the other change stays', async () => {
    await sets(first, '09:00', 'units.weight', null);
    await sets(second, '10:00', 'sleep.target', 510);
    setClock(at('11:00'));
    await settle(first, second);
    await expectBoth({ 'sleep.target': 510 });
  });

  it.each([
    ['one switched off', 'recovery.feel', false],
    ['one set to 0 seconds', 'sport.yoga.sidePause', 0],
  ])('[SET-017] %s is a change like any other', async (_, key, value) => {
    await sets(first, '09:00', key, value);
    await sets(second, '09:00', 'sleep.target', 510);
    setClock(at('11:00'));
    await settle(first, second);
    await expectBoth({ 'units.weight': 'kg', 'sleep.target': 510, [key]: value });
  });
});
