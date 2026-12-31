import { readHealthWorkouts } from '../workouts.ios';

const mockFound = { workouts: [] as unknown[] };
jest.mock('@kingstinct/react-native-healthkit', () => ({
  WorkoutActivityType: { 37: 'running' },
  queryWorkoutSamples: async () => mockFound.workouts,
}));

const [start, end] = [new Date('2026-12-16T07:00:00Z'), new Date('2026-12-16T08:00:00Z')];
const run = (kcal: number, meters: number, statistics: Record<string, number> = {}) => ({
  uuid: 'w',
  startDate: start,
  endDate: end,
  workoutActivityType: 37,
  duration: { unit: 's', quantity: 3600 },
  totalEnergyBurned: { unit: 'kcal', quantity: kcal },
  totalDistance: { unit: 'meters', quantity: meters },
  getStatistic: async (type: string) => {
    const quantity = statistics[type.replace('HKQuantityTypeIdentifier', '')] ?? 0;
    return { sumQuantity: { quantity }, averageQuantity: { quantity } };
  },
});
const read = async (workout: unknown) => {
  mockFound.workouts = [workout];
  return (await readHealthWorkouts({ start, end }))[0];
};

it('shows a 0 of a Watch as missing, not as 0', async () => {
  expect(await read(run(0, 0))).toMatchObject({ kcal: null, distanceKm: null, avgHr: null });
});

it('looks behind a total of 0, where the number can still be', async () => {
  const statistics = { ActiveEnergyBurned: 410, DistanceWalkingRunning: 8.5, HeartRate: 150 };
  expect(await read(run(0, 0, statistics))).toMatchObject({ kcal: 410, distanceKm: 8.5, avgHr: 150 });
  expect(await read(run(500, 10_000, statistics))).toMatchObject({ kcal: 500, distanceKm: 10, avgHr: 150 });
});
