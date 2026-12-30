/** @jest-environment ./tests/acceptance/food/houston-time.js */
import { food, logged, type Entry } from './food-phone';
import { healthStore, PANTRY, TELIC } from './health-store';

/**
 * FOOD-038. Another app, here the made-up Pantry Log, wrote food to Apple Health. From the app it uses:
 *
 * - `readHealthFood({ start, end })` of `@/data/foods/health.ios`, which gives the foods of other apps in that time. Its
 *   answer goes to the next one as it is, so what it looks like is free.
 * - `foodDay({ day, entries, health })` of `@/state/food`: the rows of that day in time order, and what they add up to.
 *   Calories and macros that one app wrote for the same food at the same moment are one row, however it wrote them.
 *
 * The phone is in Houston: 6 hours behind UTC in winter, 5 in summer. The same meal logged by hand in Telic and in
 * another app is not in here. Whether that is one meal or two is a question for the owner.
 */
interface Row {
  readonly name: string;
  /** For the whole amount eaten. */
  readonly kcal: number;
  /** Null = the source did not say. */
  readonly proteinG: number | null;
  readonly at: string;
  readonly source: 'telic' | 'apple-health';
  readonly canEdit: boolean;
}
interface Day {
  readonly rows: readonly Row[];
  readonly totals: { readonly kcal: number; readonly proteinG: number; readonly carbsG: number; readonly fatG: number };
}

const DAY = '2026-12-30';
const NOON = '2026-12-30T18:00:00.000Z';
const LENTILS = { name: 'Lentil stew', at: NOON, kcal: 420, proteinG: 24, carbsG: 60, fatG: 9 };
const HOWS = ['together', 'loose'] as const;

let health: ReturnType<typeof healthStore>;
beforeEach(() => {
  health = healthStore();
});
afterEach(() => {
  jest.restoreAllMocks();
});

/** The foods of a day as the app has them, from Telic and from Apple Health. `from` and `to` are the days Health is read for. */
async function read(day: string, entries: readonly Entry[] = [], [from, to] = [day, day]): Promise<Day> {
  jest.resetModules();
  jest.doMock('react-native', () => ({
    Platform: { OS: 'ios' },
    AppState: { addEventListener: () => ({ remove: () => undefined }) },
  }));
  jest.doMock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {} }));
  jest.doMock('expo-secure-store', () => ({}));
  jest.doMock('expo-constants', () => ({ __esModule: true, default: {} }));
  jest.doMock('@/state/LogContext', () => ({ useLog: jest.fn() }));
  jest.doMock('@/state/HealthContext', () => ({ useHealth: jest.fn() }));
  jest.doMock('@kingstinct/react-native-healthkit', () => health.library);
  const { readHealthFood } = jest.requireActual<typeof import('@/data/foods/health.ios')>('@/data/foods/health.ios');
  const { foodDay } = jest.requireActual<typeof import('@/state/food')>('@/state/food');
  const end = new Date(`${to}T00:00:00`);
  end.setDate(end.getDate() + 1);
  const found = await readHealthFood({ start: new Date(`${from}T00:00:00`), end });
  return foodDay({ day, entries, health: found });
}
const inTelic = (name: string, kcal: number, at: string): Entry => ({
  ...logged(food(`own:${name}`, name, { kcal }), at),
  day: DAY,
});
const names = (day: Day) => day.rows.map((row) => row.name);

describe.each(HOWS)('a food another app wrote %s', (how) => {
  it('[FOOD-038] shows in the day, as from Apple Health', async () => {
    health.write(PANTRY, how, LENTILS);
    const { rows } = await read(DAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Lentil stew', source: 'apple-health', at: NOON, proteinG: 24 });
    expect(rows[0]?.kcal).toBeCloseTo(420, 6);
  });

  it('[FOOD-038] counts once', async () => {
    health.write(PANTRY, how, LENTILS);
    const { totals } = await read(DAY);
    expect(totals.kcal).toBeCloseTo(420, 6);
    expect(totals).toMatchObject({ proteinG: 24, carbsG: 60, fatG: 9 });
  });

  it('[FOOD-038] cannot be edited in Telic, and the foods logged in Telic can', async () => {
    health.write(PANTRY, how, LENTILS);
    const { rows } = await read(DAY, [inTelic('Pear', 100, '2026-12-30T21:00:00.000Z')]);
    expect(rows.map((row) => [row.name, row.source, row.canEdit])).toEqual([
      ['Lentil stew', 'apple-health', false],
      ['Pear', 'telic', true],
    ]);
  });

  it('[FOOD-038] with calories only has unknown protein, not 0 g', async () => {
    health.write(PANTRY, how, { name: 'Trail mix', at: NOON, kcal: 300 });
    const { rows } = await read(DAY);
    expect(rows.map((row) => [row.name, row.kcal, row.proteinG])).toEqual([['Trail mix', 300, null]]);
  });

  it('[FOOD-038] has the same calories for a person whose iPhone counts in kilojoules', async () => {
    health.prefersKilojoules();
    health.write(PANTRY, how, LENTILS);
    const { rows, totals } = await read(DAY);
    expect(rows[0]?.kcal).toBeCloseTo(420, 6);
    expect(totals.kcal).toBeCloseTo(420, 6);
  });

  it('[FOOD-038] with no name still has a row that says something', async () => {
    health.write(PANTRY, how, { at: NOON, kcal: 250 });
    const { rows } = await read(DAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name.trim()).toMatch(/\w/);
  });

  it('[FOOD-038] that Telic wrote there itself is not a second food', async () => {
    health.write(TELIC, how, { name: 'Pear', at: NOON, kcal: 100, proteinG: 5, carbsG: 10, fatG: 4 });
    const { rows, totals } = await read(DAY, [inTelic('Pear', 100, NOON)]);
    expect(rows.map((row) => [row.name, row.source])).toEqual([['Pear', 'telic']]);
    expect(totals.kcal).toBe(100);
  });

  it('[FOOD-038] that Telic wrote there, and the person removed in Telic, does not come back', async () => {
    health.write(TELIC, how, { name: 'Pear', at: NOON, kcal: 100 });
    expect((await read(DAY)).rows).toEqual([]);
  });
});

describe('a day with food from both', () => {
  it('[FOOD-038] is one list in time order, and adds up to all of it', async () => {
    health.write(PANTRY, 'together', LENTILS);
    health.write(PANTRY, 'loose', { name: 'Rice pudding', at: '2026-12-31T01:30:00.000Z', kcal: 210 });
    const { rows, totals } = await read(DAY, [
      inTelic('Pear', 100, '2026-12-30T21:00:00.000Z'),
      inTelic('Oatmeal', 150, '2026-12-30T13:00:00.000Z'),
    ]);
    expect(rows.map((row) => row.name)).toEqual(['Oatmeal', 'Lentil stew', 'Pear', 'Rice pudding']);
    expect(totals.kcal).toBeCloseTo(880, 6);
  });

  it('[FOOD-038] keeps two foods apart that another app wrote for the same moment', async () => {
    health.write(PANTRY, 'together', LENTILS);
    health.write(PANTRY, 'together', { ...LENTILS, name: 'Flatbread', kcal: 180 });
    const day = await read(DAY);
    expect(names(day).sort()).toEqual(['Flatbread', 'Lentil stew']);
    expect(day.totals.kcal).toBeCloseTo(600, 6);
  });
});

describe('the day a food belongs to', () => {
  it('[FOOD-038] is the one on the wall: 23:50 is today, 00:10 is tomorrow', async () => {
    health.write(PANTRY, 'together', { name: 'Late snack', at: '2026-12-31T05:50:00.000Z', kcal: 90 });
    health.write(PANTRY, 'together', { name: 'Later snack', at: '2026-12-31T06:10:00.000Z', kcal: 80 });
    expect(names(await read(DAY, [], [DAY, '2026-12-31']))).toEqual(['Late snack']);
    expect(names(await read('2026-12-31', [], [DAY, '2026-12-31']))).toEqual(['Later snack']);
  });

  it.each([
    ['2027-03-14', '2027-03-14T06:20:00.000Z', '2027-03-15T04:40:00.000Z'],
    ['2027-11-07', '2027-11-07T05:20:00.000Z', '2027-11-08T05:40:00.000Z'],
  ])('[FOOD-038] on %s, when the clocks change, holds 00:20 and 23:40', async (day, first, last) => {
    health.write(PANTRY, 'together', { name: 'First', at: first, kcal: 50 });
    health.write(PANTRY, 'together', { name: 'Last', at: last, kcal: 50 });
    expect(names(await read(day))).toEqual(['First', 'Last']);
  });
});

describe('Apple Health that gives nothing', () => {
  const pear = () => [inTelic('Pear', 100, NOON)];

  it('[FOOD-038] because reading was refused: the day has the foods of Telic', async () => {
    health.write(PANTRY, 'together', LENTILS);
    health.refuses();
    const day = await read(DAY, pear());
    expect(names(day)).toEqual(['Pear']);
    expect(day.totals.kcal).toBe(100);
  });

  it('[FOOD-038] because the phone is locked: the day has the foods of Telic, and nothing breaks', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    health.write(PANTRY, 'together', LENTILS);
    health.isLocked();
    expect(names(await read(DAY, pear()))).toEqual(['Pear']);
  });

  it('[FOOD-038] because there is nothing: the day is empty', async () => {
    const { rows, totals } = await read(DAY);
    expect(rows).toEqual([]);
    expect(totals.kcal).toBe(0);
  });
});
