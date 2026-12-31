import { AppleHealthSource } from '../appleHealth.ios';

const SELF = { name: 'Telic', bundleIdentifier: 'app' };
const mockRequest = jest.fn();
const mockDays = jest.fn();
const mockSource = jest.fn();
jest.mock('@kingstinct/react-native-healthkit', () => ({
  CategoryValueSleepAnalysis: {},
  BiologicalSex: {},
  WorkoutActivityType: {},
  requestAuthorization: (...args: unknown[]) => mockRequest(...args),
  currentAppSource: () => mockSource(),
  queryQuantitySamples: async () => [],
  queryCategorySamples: async () => [],
  queryWorkoutSamples: async () => [],
  queryStatisticsCollectionForQuantity: async (...args: unknown[]) => mockDays(...args),
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockRequest.mockReset();
  mockDays.mockReset().mockReturnValue([]);
  mockSource.mockReset().mockReturnValue(SELF);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.useRealTimers());

const ask = async () => {
  const answer = new AppleHealthSource().requestAccess();
  await jest.runAllTimersAsync();
  return answer;
};

it('asks again when iOS fails to save the answers', async () => {
  mockRequest.mockRejectedValueOnce(new Error('Missing authorization record')).mockResolvedValueOnce(true);
  expect(await ask()).toBe(true);
  expect(mockRequest).toHaveBeenCalledTimes(2);
});

it('never throws, so the reads still run', async () => {
  mockRequest.mockRejectedValue(new Error('Missing authorization record'));
  expect(await ask()).toBe(false);
  expect(mockRequest).toHaveBeenCalledTimes(2);
});

it('asks in one sheet to save what Telic logs, and can read back all of it', async () => {
  mockRequest.mockResolvedValue(true);
  await ask();
  const [{ toRead, toShare }] = mockRequest.mock.calls[0] as [{ toRead: string[]; toShare: string[] }];
  expect(toShare.map((t) => t.replace(/HK(Quantity)?TypeIdentifier|HK/, '')).sort()).toEqual(
    [
      'ActiveEnergyBurned',
      'BodyMass',
      'DietaryCarbohydrates',
      'DietaryEnergyConsumed',
      'DietaryFatTotal',
      'DietaryProtein',
      'DietaryWater',
      'WorkoutTypeIdentifier',
    ].sort(),
  );
  expect(toRead).toEqual(expect.arrayContaining(toShare));
});

const foodFilters = async () => {
  await new AppleHealthSource().fetch({ start: new Date(0), end: new Date(86_400_000) });
  return mockDays.mock.calls
    .filter(([type]) => String(type).includes('Dietary'))
    .map(([, , , , options]) => (options as { filter: { NOT?: unknown } }).filter.NOT);
};

it("leaves Telic's own food out of the food from other apps, since the log has it", async () => {
  expect(await foodFilters()).toEqual([[{ sources: [SELF] }], [{ sources: [SELF] }]]);
});

it('still reads the food when iOS does not say which source Telic is', async () => {
  mockSource.mockImplementation(() => {
    throw new Error('no source');
  });
  expect(await foodFilters()).toEqual([undefined, undefined]);
});
