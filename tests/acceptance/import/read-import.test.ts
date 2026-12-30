import { strToU8, zipSync } from 'fflate';

import { ExerciseMatchRequest } from '@/contracts/api/payloads';

import { hevy, NOTHING } from './files';

/**
 * IMP-008 by listening: a whole file is read by the app's own code, and every request it makes is written down.
 * `readImport(file, options)` in src/data/import/readImport.ts is what the screen calls once a file was chosen: it reads
 * the table, joins the names, and asks the server about names our own rules were unsure of (POST /v1/exercises/match).
 * It answers like readWorkoutLog: a result, or a word for why it is none.
 * `mayAsk` is the stored yes to `training`, which that endpoint needs.
 */
const FILE_NAME = 'workouts-of-ada.csv';
const CSV = hevy([
  '"Evening with Nora","2 Nov 2026, 18:00","2 Nov 2026, 19:10","left knee felt odd","Bench Press (Barbell)",,"bench by the window",0,"normal",187.5,8,,,8',
  '"Evening with Nora","2 Nov 2026, 18:00","2 Nov 2026, 19:10","left knee felt odd","Shoulder Press",,"",0,"normal",61.25,11,,,',
]);
const file = { name: FILE_NAME, bytes: new Uint8Array(Buffer.from(CSV)) };
/** Pieces of the file that no server has any use for. */
const PIECES = [
  FILE_NAME,
  'Nora',
  'left knee',
  'by the window',
  '187.5',
  '61.25',
  'Nov 2026',
  '2026-11-02',
  'exercise_title',
  Buffer.from(CSV).toString('base64').slice(0, 40),
];

const SERVER = 'https://telic.test';
const TOKEN = 'a'.repeat(64);
const MATCH = '/v1/exercises/match';
interface Heard {
  readonly path: string;
  readonly body: string;
  readonly text: string;
}
let heard: Heard[] = [];

/** `answers` stands for the server when it is asked to match names. */
function phone(answers: (body: string) => Response) {
  heard = [];
  process.env.EXPO_PUBLIC_API_URL = SERVER;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const body = await request.text();
    const path = new URL(request.url).pathname;
    const head = [...request.headers].map((h) => h.join(': '));
    heard.push({ path, body, text: [decodeURIComponent(request.url), ...head, body].join('\n') });
    if (path === MATCH) return answers(body);
    return path === '/v1/devices' ? Response.json({ token: TOKEN }, { status: 201 }) : Response.json({ consents: [] });
  }) as typeof fetch;

  let part!: typeof import('@/data/import/readImport');
  jest.isolateModules(() => {
    const kept = { getItem: async () => TOKEN, setItem: async () => undefined, removeItem: async () => undefined };
    jest.doMock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: kept, ...kept }));
    jest.doMock('expo-secure-store', () => ({
      getItem: () => TOKEN,
      getItemAsync: async () => TOKEN,
      setItemAsync: async () => undefined,
    }));
    jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
    part = jest.requireActual<typeof import('@/data/import/readImport')>('@/data/import/readImport');
  });
  return (chosen: { name: string; bytes: Uint8Array }, mayAsk: boolean) =>
    part.readImport(chosen, { unit: 'lb', existing: NOTHING, mayAsk });
}
function reads(answers: (body: string) => Response) {
  const read = phone(answers);
  return async (mayAsk: boolean) => {
    const said = await read(file, mayAsk);
    if (typeof said === 'string') throw new Error(`The file was not read: ${said}`);
    return said;
  };
}
const names = (body: string) => ExerciseMatchRequest.parse(JSON.parse(body)).names;
/** A server that is sure of the first lift it is offered. */
const sure = (body: string) =>
  Response.json({ matches: names(body).map((n) => ({ name: n.name, id: n.options[0]?.id ?? null, p: 0.98 })) });
const noSignal = (): Response => {
  throw new TypeError('Network request failed');
};
const down = () => Response.json({ error: 'upstream', message: 'No answer', requestId: '1' }, { status: 502 });

const realFetch = globalThis.fetch;
const realServer = process.env.EXPO_PUBLIC_API_URL;
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realServer === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = realServer;
});

it('[IMP-008] without a yes to backing up training, an import makes no request at all', async () => {
  const r = await reads(sure)(false);
  expect(r.found).toBe(1);
  expect(heard).toEqual([]);
});

it('[IMP-008] with that yes, no request holds the file, its name or a piece of it', async () => {
  await reads(sure)(true);
  expect(PIECES.filter((piece) => heard.some((r) => r.text.includes(piece)))).toEqual([]);
});

it('[IMP-008] with that yes, all that is asked about is the name of a lift that was not clear', async () => {
  await reads(sure)(true);
  const asked = heard.filter((r) => r.path === MATCH);
  expect(asked.flatMap((r) => names(r.body).map((n) => n.name))).toEqual(['Shoulder Press']);
  // The contract drops what it does not know, so anything more in the request makes the two differ.
  for (const { body } of asked) expect(JSON.parse(body)).toEqual(ExerciseMatchRequest.parse(JSON.parse(body)));
});

it('[IMP-008] what is handed on to be added, and so to be backed up, holds neither the file nor its name', async () => {
  const r = await reads(sure)(true);
  expect(r.sessions).toHaveLength(1);
  const text = JSON.stringify(r);
  expect(
    [FILE_NAME, 'exercise_title', 'set_index', JSON.stringify(CSV.split('\n')[1]).slice(1, -1)].filter((piece) =>
      text.includes(piece),
    ),
  ).toEqual([]);
});

it.each([
  ['without signal', noSignal],
  ['when the server cannot answer', down],
])('[IMP-002] %s the file is read all the same, and the lift keeps the name it has there', async (_, answers) => {
  const r = await reads(answers)(true);
  expect([r.found, r.sessions[0]?.exercises.map((e) => e.sets.length)]).toEqual([1, [1, 1]]);
  expect(r.customExercises.map((e) => e.name)).toEqual(['Shoulder Press']);
});

it.each([
  ['a photo', 'photo.jpg', new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70])],
  ['a ZIP with no table in it', 'letters.zip', zipSync({ 'readme.txt': strToU8('Nothing to see') })],
])('[IMP-005] %s chosen by mistake gives a reason, no workouts and no request', async (_, name, bytes) => {
  expect(typeof (await phone(sure)({ name, bytes }, true))).toBe('string');
  expect(heard).toEqual([]);
});
