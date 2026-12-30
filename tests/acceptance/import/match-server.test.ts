import { emptyD1, type TestD1 } from '../data/d1';
import { newPhone, NOW, stopTheClock, type Phone } from '../data/server';

import { hevy, MONDAY } from './files';

/** IMP-008 on the server: POST /v1/exercises/match takes names of lifts and has no place for a file. */
const FILE = hevy(MONDAY);
const REQUEST = { names: [{ name: 'Shoulder Press', options: [{ id: 'db-shoulder-press', name: 'Dumbbell Shoulder Press' }] }] };
const realFetch = globalThis.fetch;
const outside = jest.fn(async () => Promise.reject(new Error('No network in tests')));
const said: string[] = [];
let db: TestD1;
let phone: Phone;

beforeEach(async () => {
  stopTheClock();
  outside.mockClear();
  said.length = 0;
  globalThis.fetch = outside as unknown as typeof fetch;
  for (const how of ['log', 'info', 'warn', 'error'] as const)
    jest.spyOn(console, how).mockImplementation((...words: unknown[]) => void said.push(words.map(String).join(' ')));
  db = emptyD1();
  phone = await newPhone(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  globalThis.fetch = realFetch;
});
const match = (body: unknown) => phone.send('POST', '/v1/exercises/match', body);

it('[IMP-008] without a yes to training even the names are refused, and go nowhere', async () => {
  expect(await match(REQUEST)).toMatchObject({ status: 403, body: { error: 'consent_required', consent: 'training' } });
  expect(outside).not.toHaveBeenCalled();
});

describe('with a yes to training', () => {
  beforeEach(async () => {
    await phone.answer('training', true, NOW);
  });

  it.each([
    ['in place of the request', FILE],
    ['in place of the name of a lift', { names: [{ name: FILE, options: [] }] }],
    ['in place of the lifts to choose from', { names: [{ name: 'Shoulder Press', options: [{ id: 'x', name: FILE }] }] }],
  ])('[IMP-008] a file sent %s is refused, goes nowhere and is not written into the log of the server', async (_, body) => {
    expect(await match(body)).toMatchObject({ status: 400, body: { error: 'bad_request' } });
    expect(outside).not.toHaveBeenCalled();
    expect(said.filter((line) => line.includes('Bench Press'))).toEqual([]);
  });
});
