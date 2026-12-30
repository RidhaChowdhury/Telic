import { CONSENTS, type ConsentKind } from '@/contracts/consent';

import { newPhone, phoneWithBackup, settle, setsOf, type Phone } from '../data/app';
import { emptyD1, type TestD1 } from '../data/d1';
import { askTheCoach, findFood, listenTo, type Heard } from '../data/listen';
import { stopTheClock } from '../data/server';
import { place } from './gym';
import { choicesOn, garage, NAME, pinned, pinsOn, SPOT, THINGS, trainedThere, trainAtIt, whereIn } from './pinned';

/**
 * GYM-005 and DATA-013 by listening, and GYM-008 and 012 where the phone keeps it. A whole phone is used, and every request it
 * makes is read. The app as it is on an iPhone, without its screens: see tests/acceptance/data/app.ts.
 */
const RELEASE_1 = (Object.keys(CONSENTS) as ConsentKind[]).filter((k) => CONSENTS[k].release === 'R1');
const OTHERS = RELEASE_1.filter((k) => k !== 'places');
const QUESTION = 'What can I train here today?';
const DRINK = { id: 'drink-1', day: '2026-12-30', at: '2026-12-30T17:00:00.000Z', ml: 250, vessel: null };

let db: TestD1;
let phone: Phone;
beforeEach(() => {
  stopTheClock();
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

/** Uses the place for a day, with everything that talks to a server: sync, the coach and the food search. */
async function aDay(kind?: Parameters<typeof trainAtIt>[1]) {
  const heard = listenTo(phone);
  await trainAtIt(phone, kind);
  await phone.sync();
  await phone.does({ type: 'water/add', entry: DRINK });
  await askTheCoach(phone, QUESTION);
  await findFood(phone, 'banana', '0000000000017');
  await phone.does({ type: 'gym/put', gym: { ...garage(kind), unit: 'kg' } });
  await phone.open();
  await phone.sync();
  return heard;
}
const said = (heard: readonly Heard[], words: readonly string[]) => words.filter((w) => heard.some((r) => r.text.includes(w)));

describe('the switch for places is off, and every other one is on', () => {
  beforeEach(async () => {
    phone = await phoneWithBackup(db);
    await phone.answer(true, OTHERS);
  });

  it.each(['home', 'work', 'hotel'] as const)(
    '[GYM-005] no request holds the name of a %s place, what is there, or where it is',
    async (kind) => {
      await phone.answer(false, ['places']);
      const heard = await aDay(kind);
      expect(said(heard, [NAME, ...THINGS])).toEqual([]);
      expect(heard.flatMap((r) => whereIn(r.text))).toEqual([]);
      // It was listened to: the workout that was done there did go up.
      expect(said(heard, ['push-1', QUESTION])).toEqual(['push-1', QUESTION]);
    },
  );

  it('[GYM-005] the same when the question about places was never answered', async () => {
    const heard = await aDay();
    expect(said(heard, [NAME, ...THINGS])).toEqual([]);
    expect(heard.flatMap((r) => whereIn(r.text))).toEqual([]);
  });

  it('[GYM-005] after a yes that was taken back, what is changed from then on stays on the phone', async () => {
    await phone.answer(true, ['places']);
    await phone.sync();
    await phone.answer(false, ['places']);
    const heard = await aDay();
    expect(said(heard, [NAME, ...THINGS])).toEqual([]);
  });

  it('[GYM-005] the place works all the same', async () => {
    await aDay();
    expect(phone.log.gyms.map((g) => g.name)).toEqual([NAME]);
    expect(await pinsOn(phone)).toMatchObject([{ placeId: 'garage-1', ...SPOT }]);
  });
});

describe('every switch is on', () => {
  beforeEach(async () => {
    phone = await phoneWithBackup(db);
    await phone.answer(true, RELEASE_1);
  });

  it.each(['gym', 'home', 'park'] as const)(
    '[DATA-013] no request says where a %s is, and the server does not know',
    async (kind) => {
      const heard = await aDay(kind);
      // Its name goes up with the yes, so this phone did tell about the place.
      expect(said(heard, [NAME])).toEqual([NAME]);
      expect(heard.flatMap((r) => whereIn(r.text))).toEqual([]);
      expect(heard.filter((r) => new URL(r.url).pathname.startsWith('/v1/places'))).toEqual([]);
      expect(db.tablesHolding('47.6134')).toEqual([]);
    },
  );

  it('[DATA-013] another phone of the same person gets the place, and not where it is', async () => {
    await aDay();
    const second = await phoneWithBackup(db);
    await second.answer(true, RELEASE_1);
    await settle(phone, second);
    expect(second.log.gyms).toEqual(phone.log.gyms);
    expect(await pinsOn(second)).toEqual([]);
    expect(whereIn(JSON.stringify([second.log, second.records()]))).toEqual([]);
  });

  it('[DATA-013] nothing the app writes to its log says where it is', async () => {
    const ways = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = ways.map((way) => jest.spyOn(console, way).mockImplementation(() => undefined));
    await aDay();
    await phone.does({ type: 'gym/remove', id: 'garage-1' });
    const lines = spies.flatMap((s) =>
      s.mock.calls.flat().map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))),
    );
    spies.forEach((s) => s.mockRestore());
    expect(whereIn(lines.join('\n'))).toEqual([]);
  });

  it('[DATA-013] a crash because it could not be saved does not say where it is', async () => {
    await phone.does({ type: 'gym/put', gym: garage() });
    phone.database.file.exec(
      "CREATE TRIGGER no_space BEFORE INSERT ON pins BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END",
    );
    // Everything a crash report could be made from: the error, and the errors below it.
    const texts: string[] = [];
    await pinned(phone).catch((e: unknown) => {
      for (let error = e; error instanceof Error; error = error.cause)
        texts.push(error.message, String(error.stack), JSON.stringify(error, Object.getOwnPropertyNames(error)));
    });
    expect(whereIn(texts.join('\n'))).toEqual([]);
    expect(await pinsOn(phone)).toEqual([]);
  });
});

describe('the current place is removed', () => {
  beforeEach(async () => {
    phone = await newPhone(db);
    await phone.does({ type: 'gym/put', gym: place({ id: 'hall-2' }) });
    await phone.does({ type: 'gym/put', gym: { ...garage(), usual: false } });
    await pinned(phone);
    await phone.does({ type: 'session/put', session: trainedThere() });
    await phone.does({ type: 'gym/remove', id: 'garage-1' });
    await phone.open();
  });

  it('[GYM-008] the sets that were logged there are still there', () => {
    expect(phone.log.gyms.map((g) => g.id)).toEqual(['hall-2']);
    expect(setsOf(phone.log, 'push-1')).toEqual([
      {
        name: 'Bench',
        sets: [
          [92.5, 5, true],
          [95, 4, true],
        ],
      },
    ]);
  });

  it('[GYM-008] and where it was is gone from the phone, at the latest when the app is opened again', async () => {
    expect(await pinsOn(phone)).toEqual([]);
    expect(phone.database.rows('SELECT * FROM pins')).toEqual([]);
  });
});

describe('airplane mode', () => {
  it('[GYM-012] a place that is added, pinned and trained at without signal is there when the app opens again', async () => {
    phone = await phoneWithBackup(db);
    await phone.answer(true, RELEASE_1);
    await phone.sync();
    phone.network.offline = true;
    await trainAtIt(phone);
    await phone.sync();
    await phone.open();
    expect(phone.log.gyms).toEqual([garage()]);
    expect(phone.log.sessions).toMatchObject([{ id: 'push-1', gymId: 'garage-1' }]);
    expect(await pinsOn(phone)).toMatchObject([{ placeId: 'garage-1', ...SPOT }]);
    expect(await choicesOn(phone)).toMatchObject([{ placeA: 'garage-1', placeB: 'hall-2', chosen: 'garage-1' }]);
  });
});
