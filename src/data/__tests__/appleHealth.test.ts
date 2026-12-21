import { AppleHealthSource } from '../appleHealth.ios';

const mockRequest = jest.fn();
jest.mock('@kingstinct/react-native-healthkit', () => ({
  CategoryValueSleepAnalysis: {},
  BiologicalSex: {},
  WorkoutActivityType: {},
  requestAuthorization: (...args: unknown[]) => mockRequest(...args),
}));

const ask = async () => {
  const answer = new AppleHealthSource().requestAccess();
  await jest.runAllTimersAsync();
  return answer;
};

beforeEach(() => {
  jest.useFakeTimers();
  mockRequest.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.useRealTimers());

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
