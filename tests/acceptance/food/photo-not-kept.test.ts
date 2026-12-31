import { inspect } from 'node:util';

import { NOW } from '../data/server';

import { named, plate } from './photo-models';
import { photoOf, PhotoServer, type ServerPhone } from './photo-server';

/**
 * The yes to photos says: "The photo goes to our server, to Cloudflare for sorting and to Anthropic for reading, and is not
 * kept". So nobody else gets it, those two get nothing beside it that says whose it is, and afterwards it is nowhere.
 */
const SHOWS = 'LUNCH-ON-A-BLUE-TABLE';
const FOOD = 'Zanzibar stew';
/** What the reader may write about where it is and who is there. It is asked for, and it is nobody's business. */
const PLACE = 'Blue Door Kitchen, a woman with red hair at the table';
const APPLE_ID = '000000.photo-test';

let server: PhotoServer;
let phone: ServerPhone;
let log: string[];
beforeEach(async () => {
  server = new PhotoServer();
  phone = await server.phone('food_photo');
  await server.signIn(phone, APPLE_ID);
  server.reader.sees(plate([named(FOOD, 300, [110, 8, 9, 5])], { place: PLACE }));
  log = [];
  for (const level of ['debug', 'log', 'info', 'warn', 'error', 'trace'] as const)
    jest.spyOn(console, level).mockImplementation((...said: unknown[]) => {
      log.push(...said.map((s) => (typeof s === 'string' ? s : inspect(s, { depth: 8 }))));
    });
});
afterEach(() => server.close());

const photo = photoOf(SHOWS, { takenAt: NOW, localHour: 18 });
/** The middle of the photo as it is sent, whatever stands before and after it. */
const PIECE = photo.image.base64.slice(60, 120);
/** Everything that says which phone, or whose, asked. */
const who = () => [server.person(phone), phone.token, APPLE_ID];
const isRead = async () => expect((await server.read(phone, photo)).names).toEqual([FOOD]);

const ENDINGS: [string, () => void][] = [
  ['was read', () => undefined],
  ['has no food in it', () => server.reader.sees(plate([], { kind: 'none', place: PLACE }))],
  ['could not be read', () => server.reader.does({ status: 500 })],
  ['got a wrong answer', () => server.reader.does({ says: `${FOOD} at ${PLACE}` })],
  ['could not be sorted', () => (server.sorter.trouble = 'an error')],
];

describe.each(ENDINGS)('a photo that %s', (_, ends) => {
  beforeEach(async () => {
    await isRead();
    log.length = 0;
    ends();
    expect((await server.read(phone, { ...photo, photoId: 'the-second' })).status).toBeLessThan(600);
  });

  it('[FOOD-047] is in no table and in no store for files', () => {
    for (const text of [PIECE, SHOWS]) expect(server.db.tablesHolding(text)).toEqual([]);
    expect(server.stored).toEqual([]);
  });

  it('[FOOD-047] is in no log, nor is what was on it, or whose it was', () => {
    const logged = log.join('\n');
    const secrets = { PIECE, SHOWS, FOOD, PLACE };
    const given = Object.entries(secrets).filter(([, text]) => logged.toLowerCase().includes(text.toLowerCase()));
    expect(given.map(([what]) => what)).toEqual([]);
    expect(who().filter((secret) => logged.includes(secret))).toEqual([]);
  });
});

it('[FOOD-047] the photo goes to the two that the person was told about, and to nobody else', async () => {
  await isRead();
  expect([...new Set(server.outside)]).toEqual(['https://api.anthropic.com/v1/messages']);
});

it('[FOOD-047] neither of them is told whose photo it is', async () => {
  await isRead();
  const sent = [...server.reader.asked.map((asked) => asked.besidesThePhoto), ...server.sorter.sent].join('\n');
  expect(sent.length).toBeGreaterThan(0);
  expect([...who(), photo.photoId].filter((secret) => sent.includes(secret))).toEqual([]);
});

it('[FOOD-047] what the reader wrote about the place and the people never goes on, and is not kept', async () => {
  const reading = await server.read(phone, photo);
  expect(reading.names).toEqual([FOOD]);
  for (const word of ['Blue Door', 'red hair']) {
    expect(reading.raw).not.toContain(word);
    expect(server.db.tablesHolding(word)).toEqual([]);
  }
});

it('[FOOD-047] the server keeps no food from it either: only what the person then logs is theirs to back up', async () => {
  const before = server.db.rows('SELECT count(*) AS n FROM entries')[0]?.n;
  await isRead();
  expect(server.db.rows('SELECT count(*) AS n FROM entries')[0]?.n).toBe(before);
});
