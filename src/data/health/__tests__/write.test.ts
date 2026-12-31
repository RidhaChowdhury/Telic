import { AMOUNTS } from '@/domain/health/writes';

import { isInHealth, putInHealth } from '../write.ios';
import { emptyPhone, keep, phone, quantity } from './writable';

jest.mock('@kingstinct/react-native-healthkit', () => jest.requireActual('./writable').library);

const AT = '2026-12-16T12:00:00.000Z';
const ID = 'food:a';
const put = (energy: number | null, more: Record<string, number> = {}) =>
  putInHealth(ID, AMOUNTS.food, energy === null ? null : { at: AT, amounts: { energy, ...more }, name: 'Oats' });
const energies = () => phone.kept.filter((s) => s.type === quantity('DietaryEnergyConsumed')).map((s) => s.quantity);

let warned: jest.SpyInstance;
beforeEach(() => {
  emptyPhone();
  warned = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('writes what is known, at the time it was eaten, and nothing for what is not', async () => {
  expect(await put(200, { protein: 10 })).toBe(true);
  expect(phone.kept.map((s) => [s.type, s.quantity, s.start.toISOString()])).toEqual([
    [quantity('DietaryEnergyConsumed'), 200, AT],
    [quantity('DietaryProtein'), 10, AT],
  ]);
  expect(phone.kept[0]!.metadata).toMatchObject({ HKFoodType: 'Oats', HKWasUserEntered: true });
});

it('says in which unit every number is', async () => {
  const at = AT;
  await put(200, { protein: 10, carbs: 30, fat: 5 });
  await putInHealth('water:d', AMOUNTS.water, { at, amounts: { water: 250 } });
  await putInHealth('measure:m', AMOUNTS.measure, { at, amounts: { weight: 80.5 } });
  expect(phone.kept.map((s) => [s.type, s.quantity, s.unit])).toEqual([
    [quantity('DietaryEnergyConsumed'), 200, 'kcal'],
    [quantity('DietaryProtein'), 10, 'g'],
    [quantity('DietaryCarbohydrates'), 30, 'g'],
    [quantity('DietaryFatTotal'), 5, 'g'],
    [quantity('DietaryWater'), 250, 'mL'],
    [quantity('BodyMass'), 80.5, 'kg'],
  ]);
});

it('done twice, it is there once', async () => {
  await put(200, { protein: 10 });
  await put(200, { protein: 10 });
  expect(phone.writes).toBe(2);
});

it('changes and takes out what it wrote', async () => {
  await put(200, { protein: 10 });
  await put(300);
  expect(phone.kept.map((s) => s.quantity)).toEqual([300]);
  await put(null);
  expect(phone.kept).toEqual([]);
});

it("leaves another app's food alone, also with the same id", async () => {
  const now = new Date(AT);
  keep(
    {
      type: quantity('DietaryEnergyConsumed'),
      quantity: 500,
      unit: 'kcal',
      start: now,
      end: now,
      metadata: { HKExternalUUID: ID },
    },
    'Another app',
  );
  await put(null);
  expect(energies()).toEqual([500]);
  // It cannot be taken out, and a second one beside it would count twice.
  await put(200);
  expect(energies()).toEqual([500]);
});

it('writes nothing that is not allowed, and the rest still goes', async () => {
  phone.answers[quantity('DietaryEnergyConsumed')] = 'refused';
  expect(await put(200, { protein: 10 })).toBe(true);
  expect(phone.kept.map((s) => s.type)).toEqual([quantity('DietaryProtein')]);
});

it('waits to take out what is there, when saving was turned off since', async () => {
  await put(200);
  phone.answers[quantity('DietaryEnergyConsumed')] = 'refused';
  expect(await put(null)).toBe(false);
  phone.answers = {};
  expect(await put(null)).toBe(true);
  expect(phone.kept).toEqual([]);
});

it('does not take "nothing there" for an answer while saving is off, since Health says that of what may not be read too', async () => {
  await put(200);
  Object.assign(phone, { otherwise: 'refused', readingOff: true });
  expect(await isInHealth(ID, AMOUNTS.food)).toBeNull();
  expect(await put(null)).toBe(false);
  phone.otherwise = 'allowed';
  expect(await isInHealth(ID, AMOUNTS.food)).toBe(true);
  expect(await put(null)).toBe(true);
  expect(phone.kept).toEqual([]);
  expect(await isInHealth(ID, AMOUNTS.food)).toBe(false);
});

it('does not ask Health about a kind that was never on the sheet', async () => {
  phone.otherwise = 'never asked';
  expect(await isInHealth(ID, AMOUNTS.food)).toBe(false);
  expect(await put(200)).toBe(true);
  expect(warned).not.toHaveBeenCalled();
});

it('says that it has to be tried again when Health cannot be read, and does not log why', async () => {
  phone.locked = true;
  await expect(isInHealth(ID, AMOUNTS.food)).rejects.toThrow();
  expect(await put(200)).toBe(false);
  expect(JSON.stringify(warned.mock.calls)).not.toMatch(/187|inaccessible/);
});
