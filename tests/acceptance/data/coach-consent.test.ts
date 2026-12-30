import { ENDPOINTS, type Endpoint } from '@/contracts/api/endpoints';
import { ApiError } from '@/contracts/api/errors';
import { CoachResults, CoachTurn, ExerciseMatchRequest, Me, PhotoRequest } from '@/contracts/api/payloads';
import type { ConsentKind } from '@/contracts/consent';
import { DEFAULT_COACH } from '@/contracts/entities/coach';

import { emptyD1, type TestD1 } from './d1';
import { ask, newPhone, stopTheClock, type Phone } from './server';

/** DATA-003. Every request below is well formed, so the missing yes is the only reason to refuse it. */
const BODIES: Record<string, unknown> = {
  'POST /v1/coach/turns': CoachTurn.parse({
    turnId: 'turn-1',
    text: 'Should I train today?',
    image: null,
    origin: 'typed',
    about: null,
    now: { at: '2026-12-30T18:00:00.000Z', day: '2026-12-30', clock: '12:00', zone: 'America/Chicago' },
    profile: 'Adult, 170 cm, 70 kg. Runs and climbs.',
    today: null,
    week: null,
    history: [],
    summary: null,
    memories: [],
    prefs: { ...DEFAULT_COACH, enabled: true },
  }),
  'POST /v1/coach/turns/{turnId}/results': CoachResults.parse({
    results: [{ callId: 'call-1', ok: true, content: '7 h of sleep' }],
  }),
  'POST /v1/foods/photo': PhotoRequest.parse({
    photoId: 'photo-1',
    image: { type: 'image/jpeg', base64: '/9j/4AAQSkZJRg==' },
    takenAt: '2026-12-30T18:00:00.000Z',
    localHour: 12,
  }),
  'POST /v1/exercises/match': ExerciseMatchRequest.parse({
    names: [{ name: 'Incline push', options: [{ id: 'incline-bench-press', name: 'Incline Barbell Bench Press' }] }],
  }),
};

const needing = (which: (kind: ConsentKind) => boolean) =>
  Object.entries<Endpoint>(ENDPOINTS)
    .filter(([, e]) => e.release === 'R1' && e.consent !== undefined && which(e.consent))
    .map(([route, e]) => [route, e.consent as ConsentKind] as const);

const COACH_ROUTES = needing((kind) => kind === 'coach');
const OTHER_AI_ROUTES = needing((kind) => kind !== 'coach');

const MORNING = '2026-12-30T09:00:00.000Z';
const NOON = '2026-12-30T12:00:00.000Z';

let db: TestD1;
let phone: Phone;
const network = jest.fn(async () => {
  throw new Error('No network in tests');
});
const realFetch = globalThis.fetch;

const send = (from: Phone, route: string) => {
  const body = BODIES[route];
  if (!body) throw new Error(`${route} is new: add a well formed body for it here`);
  const [method = '', path = ''] = route.split(' ');
  return from.send(method, path.replace('{turnId}', 'turn-1'), body);
};

const expectRefused = (answer: { status: number; body: unknown }, kind: ConsentKind) => {
  expect(answer).toMatchObject({ status: 403, body: { error: 'consent_required', consent: kind } });
  expect(() => ApiError.parse(answer.body)).not.toThrow();
};

beforeEach(async () => {
  stopTheClock();
  network.mockClear();
  globalThis.fetch = network as unknown as typeof fetch;
  db = emptyD1();
  phone = await newPhone(db);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

describe('an AI request without a stored yes', () => {
  it.each(COACH_ROUTES)('[DATA-003] %s is refused when the coach was never asked about', async (route) => {
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(OTHER_AI_ROUTES)('[DATA-003] %s is refused without its own yes, %s', async (route, kind) => {
    expectRefused(await send(phone, route), kind);
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused after a no', async (route) => {
    await phone.answer('coach', false, NOON);
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused after a yes that was taken back', async (route) => {
    await phone.answer('coach', true, MORNING);
    await phone.answer('coach', false, NOON);
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused when an older yes arrives after a newer no', async (route) => {
    await phone.answer('coach', false, NOON);
    await phone.answer('coach', true, MORNING);
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused with a yes to everything on the backup screen', async (route) => {
    for (const kind of ['training', 'food', 'recovery', 'body'] as const) await phone.answer(kind, true, MORNING);
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused when the yes came from somebody else', async (route) => {
    const other = await newPhone(db);
    await other.answer('coach', true, MORNING);
    expectRefused(await send(phone, route), 'coach');
  });

  it.each(COACH_ROUTES)('[DATA-003] %s asks nobody else before it refuses', async (route) => {
    expectRefused(await send(phone, route), 'coach');
    expect(network).not.toHaveBeenCalled();
  });

  it.each(COACH_ROUTES)('[DATA-003] %s is refused as unknown without a token', async (route) => {
    const [method = '', path = ''] = route.split(' ');
    const answer = await ask(db, method, path.replace('{turnId}', 'turn-1'), BODIES[route]);
    expect(answer).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
  });
});

describe('an AI request with a stored yes', () => {
  // What the coach then says is a later task. Here it only matters that the yes opens the door.
  it.each(COACH_ROUTES)('[DATA-003] %s is no longer refused for want of a yes', async (route) => {
    await phone.answer('coach', true, MORNING);
    const answer = await send(phone, route);
    expect([401, 403, 404]).not.toContain(answer.status);
  });
});

describe('how a yes is kept', () => {
  const stored = () => db.rows('SELECT kind, granted, at, wording FROM consents');

  it('[DATA-003] a yes is stored with its date and the version of the text', async () => {
    await phone.answer('coach', true, MORNING, '2027-01-05');
    expect(stored()).toEqual([{ kind: 'coach', granted: 1, at: MORNING, wording: '2027-01-05' }]);
  });

  it('[DATA-003] the answer to a yes shows it back, with its date and text version', async () => {
    const answer = await phone.answer('coach', true, MORNING, '2027-01-05');
    expect(answer.status).toBe(200);
    expect(Me.parse(answer.body).consents).toEqual([{ kind: 'coach', granted: true, at: MORNING, wording: '2027-01-05' }]);
  });

  it('[DATA-003] a new yes to a new text takes the place of the old one', async () => {
    await phone.answer('coach', true, MORNING, '2027-01-05');
    await phone.answer('coach', true, NOON, '2027-02-01');
    expect(stored()).toEqual([{ kind: 'coach', granted: 1, at: NOON, wording: '2027-02-01' }]);
  });

  it('[DATA-003] an older answer that arrives late changes nothing', async () => {
    await phone.answer('coach', false, NOON, '2027-02-01');
    await phone.answer('coach', true, MORNING, '2027-01-05');
    expect(stored()).toEqual([{ kind: 'coach', granted: 0, at: NOON, wording: '2027-02-01' }]);
  });

  it.each([
    ['date', { kind: 'coach', granted: true, wording: '2027-01-05' }],
    ['text version', { kind: 'coach', granted: true, at: MORNING }],
  ])('[DATA-003] a yes without its %s is refused and not stored', async (_, consent) => {
    const answer = await phone.send('PUT', '/v1/consents', { consents: [consent] });
    expect(answer).toMatchObject({ status: 400, body: { error: 'bad_request' } });
    expect(stored()).toEqual([]);
  });
});
