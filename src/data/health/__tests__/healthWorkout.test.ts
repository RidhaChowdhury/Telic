import { removeWorkoutFromHealth, saveWorkoutToHealth } from '@/native/healthWorkout.ios';

import { emptyPhone, keep, phone, WORKOUT } from './writable';

jest.mock('@kingstinct/react-native-healthkit', () => jest.requireActual('./writable').library);

const [start, end] = [new Date('2026-12-16T07:00:00Z'), new Date('2026-12-16T08:00:00Z')];
const lift = { id: 's', start, end, kcal: 250 };
const LIFTING = 50;
const watch = (from: string, activity: number) =>
  keep({ type: WORKOUT, quantity: 0, start: new Date(from), end, metadata: {}, activity }, 'Another app');
let warned: jest.SpyInstance;

beforeEach(() => {
  emptyPhone();
  warned = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('asks once, and saves a lift with its energy', async () => {
  phone.otherwise = 'never asked';
  expect(await saveWorkoutToHealth(lift)).toMatchObject({ status: 'saved', workoutId: phone.kept[0]!.uuid, kcal: 250 });
  expect(phone.kept).toMatchObject([{ activity: LIFTING, totals: { energyBurned: 250 }, metadata: { HKExternalUUID: 's' } }]);
  await saveWorkoutToHealth(lift);
  expect([phone.sheets, phone.writes]).toEqual([1, 1]);
});

it('two saves at once are one workout', async () => {
  const both = await Promise.all([saveWorkoutToHealth(lift), saveWorkoutToHealth(lift)]);
  expect(phone.kept).toHaveLength(1);
  expect(both[0]).toEqual(both[1]);
});

it('a change that comes while it is being saved is not lost', async () => {
  const earlier = new Date('2026-12-16T06:30:00Z');
  await Promise.all([saveWorkoutToHealth(lift), saveWorkoutToHealth({ ...lift, start: earlier })]);
  expect(phone.kept.map((w) => w.start)).toEqual([earlier]);
});

it('without a yes nothing is written', async () => {
  phone.otherwise = 'refused';
  expect(await saveWorkoutToHealth(lift)).toMatchObject({ status: 'declined', workoutId: null });
  expect(phone.writes).toBe(0);
});

it('uses the one a Watch recorded, and leaves its id in Health', async () => {
  watch('2026-12-16T07:10:00Z', LIFTING);
  expect(await saveWorkoutToHealth(lift)).toEqual({ status: 'linked', workoutId: null, kcal: 250 });
  expect(phone.writes).toBe(0);
});

it('a climb on the Watch is not the run', async () => {
  watch('2026-12-16T07:00:30Z', 9);
  expect(await saveWorkoutToHealth({ ...lift, sportId: 'run' })).toMatchObject({ status: 'saved' });
  expect(phone.kept).toHaveLength(2);
});

it('takes out only its own, and says when it has to be tried again', async () => {
  watch('2026-12-16T05:00:00Z', 9);
  await saveWorkoutToHealth(lift);
  phone.otherwise = 'refused';
  expect(await removeWorkoutFromHealth('s')).toBe(false);
  phone.otherwise = 'allowed';
  expect(await removeWorkoutFromHealth('s')).toBe(true);
  expect(phone.kept.map((w) => w.by)).toEqual(['Another app']);
});

it('when Health cannot be read it failed, with no word of why in the log', async () => {
  phone.locked = true;
  expect(await saveWorkoutToHealth(lift)).toMatchObject({ status: 'failed' });
  expect(warned.mock.calls).toEqual([['Apple Health: saving the workout failed']]);
});
