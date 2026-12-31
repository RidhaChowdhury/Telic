import type { z } from 'zod';

import { CoachTurn } from '@/contracts/api/payloads';
import { CoachMemory } from '@/contracts/entities/coach';
import { addDays } from '@/domain/dates';
import * as built from '@/state/memory';
import type { LogAction, LogState } from '@/state/logStore';

import { heldBy, newPhone, setClock, settle, twoPhones, type Phone } from '../data/app';
import { emptyD1, type TestD1 } from '../data/d1';
import { stopTheClock } from '../data/server';
import { at } from '../data/two-phones';

import { NOW } from './coach-people';
import { cardOf, EARLY, KETTLEBELL, memory, NUMBERS, ONE_OF_EACH, RACE, SHOULDER, SLEEP, type Memory } from './memories';

/**
 * COACH-021 on the phone: what Settings shows of what the coach remembers, what fixing and forgetting do to it, and what
 * goes along with the next message. The server's half is in memory-on-server.test.ts.
 *
 * The screen and the chat need these names from src/state/memory.ts, a file that loads nothing of React Native. They look
 * like those of the rest of the log: `memoryEdits` is made as `logEdits` is, in src/state/logActions.ts.
 */
interface MemoryApi {
  /** Everything that is remembered, also what is under Older: the rows of What it remembers. In any order. */
  coachMemories(log: LogState): readonly Memory[];
  /** What goes along with a message, as `CoachTurn.memories`. */
  memoriesFor(log: LogState, message: Pick<z.infer<typeof CoachTurn>, 'text' | 'now'>): readonly Memory[];
  memoryEdits(
    dispatch: (a: LogAction) => void,
    current: () => LogState,
  ): {
    fix(id: string, text: string): void;
    forget(id: string): void;
    forgetAll(): void;
    /** A message has gone out with these. It says when each was last of use, and is no edit of the person. */
    used(ids: readonly string[]): void;
  };
}
const { coachMemories, memoriesFor, memoryEdits }: MemoryApi = built;

let db: TestD1;
beforeEach(() => {
  stopTheClock();
  setClock(at('06:00'));
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

const byId = (list: readonly Memory[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const shown = (phone: Phone) => byId(coachMemories(phone.log));
const message = (text = 'What should I do today?', now = NOW) => ({ text, now });
const sent = (phone: Phone, ...asked: Parameters<typeof message>) => byId(memoriesFor(phone.log, message(...asked)));
const texts = (list: readonly Memory[]) => list.map((m) => m.text);

/** What the person does on the page, saved as the app saves it. */
async function edits(phone: Phone, act: (page: ReturnType<MemoryApi['memoryEdits']>) => void) {
  act(
    memoryEdits(
      (action) => phone.doesAtOnce(action),
      () => phone.log,
    ),
  );
  await phone.does();
}

/** Puts records in the closed app's database, as docs/SCHEMA.md, section 5, has them. The chat does this once S6-04 is there. */
async function holds(phone: Phone, records: readonly (readonly [kind: string, id: string, at: string, body: unknown])[]) {
  for (const [kind, id, when, body] of records)
    phone.database.rows(
      `INSERT INTO records (kind, id, at, body, edited_at, deleted, dirty) VALUES (?, ?, ?, ?, ?, 0, 1) RETURNING id`,
      kind,
      id,
      when,
      JSON.stringify(body),
      new Date().toISOString(),
    );
  await phone.open();
}
const remembers = (phone: Phone, ...memories: Memory[]) =>
  holds(
    phone,
    memories.map((m) => ['coach_memory', m.id, m.createdAt, m] as const),
  );

/** The tables of the phone, and of the server, that still have these words in them. */
const placesWith = (words: string, ...phones: Phone[]) => [
  ...db.tablesHolding(words).map((table) => `server: ${table}`),
  ...phones.flatMap((phone) =>
    phone.database
      .dump()
      .tables.filter((t) => JSON.stringify(t.rows).includes(words))
      .map((t) => `phone: ${t.name}`),
  ),
];

describe('one phone, with no backup', () => {
  let phone: Phone;
  beforeEach(async () => {
    phone = await newPhone(db);
  });

  it('[COACH-021] shows nothing and sends nothing when nothing is remembered', async () => {
    expect(shown(phone)).toEqual([]);
    expect(sent(phone)).toEqual([]);
  });

  it('[COACH-021] shows everything that is remembered: every kind, however it came about, and what is under Older', async () => {
    await remembers(phone, ...ONE_OF_EACH);
    expect(shown(phone)).toEqual(byId(ONE_OF_EACH));
  });

  it('[COACH-021] still shows what no longer goes along, for as long as it is kept', async () => {
    setClock('2027-07-01T18:00:00.000Z');
    await remembers(phone, ...ONE_OF_EACH);
    expect(texts(shown(phone))).toEqual(texts(byId(ONE_OF_EACH)));
  });

  it('[COACH-021] sends what is not under Older, as the server takes it', async () => {
    await remembers(phone, ...ONE_OF_EACH);
    expect(texts(sent(phone))).toEqual(texts([EARLY, SHOULDER, RACE, NUMBERS, SLEEP]));
    expect(CoachTurn.shape.memories.parse(sent(phone))).toEqual(sent(phone));
  });

  it.each([
    ['other words', 'Trains at 19:00, after work'],
    ['quotes, a picture and other letters', '„Früh“ um 6 🏃 早朝 \'"'],
    ['exactly 120 letters', 'b'.repeat(120)],
  ])('[COACH-021] fixed with %s, it shows and sends the new words and not the old', async (_, text) => {
    await remembers(phone, EARLY, SHOULDER);
    await edits(phone, (page) => page.fix(EARLY.id, text));
    expect(shown(phone)).toEqual([{ ...EARLY, text, from: 'fixed' }, SHOULDER]);
    expect(texts(sent(phone))).toEqual([text, SHOULDER.text]);

    await phone.open();
    expect(texts(shown(phone))).toEqual([text, SHOULDER.text]);
    expect(placesWith(EARLY.text, phone)).toEqual([]);
  });

  it.each([
    ['nothing', ''],
    ['only spaces', '   '],
    ['121 letters', 'b'.repeat(121)],
  ])('[COACH-021] fixed with %s, it never becomes a memory that no server takes', async (_, text) => {
    await remembers(phone, EARLY, SHOULDER);
    await edits(phone, (page) => page.fix(EARLY.id, text));
    expect(shown(phone).map((m) => m.id)).toEqual([EARLY.id, SHOULDER.id]);
    for (const m of shown(phone)) {
      expect(CoachMemory.safeParse(m).success).toBe(true);
      expect(m.text.trim()).not.toBe('');
    }
  });

  it.each([
    ['one in use', EARLY],
    ['one of our own making', SLEEP],
    ['one under Older', KETTLEBELL],
  ])('[COACH-021] forgets %s: it is not shown and not sent, and its words are nowhere on the phone', async (_, gone) => {
    await remembers(phone, ...ONE_OF_EACH);
    await edits(phone, (page) => page.forget(gone.id));
    const left = byId(ONE_OF_EACH.filter((m) => m !== gone));
    expect(shown(phone)).toEqual(left);
    expect(texts(sent(phone, gone.text))).not.toContain(gone.text);

    await phone.open();
    expect(shown(phone)).toEqual(left);
    expect(placesWith(gone.text, phone)).toEqual([]);
  });

  it('[COACH-021] forgets everything: two hundred in use, and those under Older', async () => {
    const all = Array.from({ length: 203 }, (_, i) =>
      memory(`m${i}`, `Thing number ${i}`, { status: i < 200 ? 'live' : 'older' }),
    );
    await remembers(phone, ...all);
    expect(shown(phone)).toHaveLength(203);
    await edits(phone, (page) => page.forgetAll());
    expect(shown(phone)).toEqual([]);
    expect(sent(phone, 'Thing number 7')).toEqual([]);

    await phone.open();
    expect(shown(phone)).toEqual([]);
    expect(placesWith('Thing number', phone)).toEqual([]);
  });

  it('[COACH-021] forgets everything when there is nothing, and one that is gone already, without a fault', async () => {
    await edits(phone, (page) => page.forgetAll());
    await edits(phone, (page) => page.forget('m1'));
    expect(shown(phone)).toEqual([]);
  });

  it('[COACH-021] asks no server for any of it', async () => {
    await remembers(phone, ...ONE_OF_EACH);
    await edits(phone, (page) => page.fix(NUMBERS.id, 'Wants few numbers'));
    await edits(phone, (page) => page.forgetAll());
    await phone.sync();
    expect(phone.network.calls).toEqual([]);
  });
});

/** docs/specs/coach.md, 8.4 and 8.8. At most 30 go along (`CoachTurn`). */
describe('which ones go along with a message', () => {
  let phone: Phone;
  beforeEach(async () => {
    phone = await newPhone(db);
  });
  const many = (n: number, rest: Partial<Memory> = {}) =>
    Array.from({ length: n }, (_, i) => memory(`n${i}`, `Likes song ${i}`, { kind: 'preference', ...rest }));

  it('[COACH-021] everything the person has to be careful with, before anything else', async () => {
    const careful = Array.from({ length: 12 }, (_, i) =>
      memory(`c${i}`, `Careful with movement ${i}`, {
        kind: 'constraint',
        createdAt: '2026-08-01T18:00:00.000Z',
        lastUsedAt: '2026-10-01T18:00:00.000Z',
      }),
    );
    await remembers(phone, ...many(40), ...careful);
    const going = texts(sent(phone));
    expect(going).toHaveLength(30);
    expect(going).toEqual(expect.arrayContaining(texts(careful)));
  });

  it('[COACH-021] of forty that are alike, the one the message is about', async () => {
    const ski = memory('zz', 'Skis every March', { kind: 'preference' });
    await remembers(phone, ...many(40), ski);
    expect(texts(sent(phone, 'How do I get ready to ski in March?'))).toContain(ski.text);
  });

  it('[COACH-021] nothing that was not used for 180 days', async () => {
    const lastUsed = (daysAgo: number) => new Date(Date.parse(NOW.at) - daysAgo * 86_400_000).toISOString();
    const old = { kind: 'preference', createdAt: '2026-01-02T18:00:00.000Z' } as const;
    await remembers(
      phone,
      memory('a', 'Used 179 days ago', { ...old, lastUsedAt: lastUsed(179) }),
      memory('b', 'Used 181 days ago', { ...old, lastUsedAt: lastUsed(181) }),
    );
    expect(texts(sent(phone))).toEqual(['Used 179 days ago']);
  });

  it('[COACH-021] a date until the end of its day where the person is, and not the day after', async () => {
    await remembers(phone, RACE);
    // The clocks go forward in Chicago on March 14, 2027. At 23:30 there it is March 15 in London.
    const late = { ...NOW, at: '2027-03-15T04:30:00.000Z', day: '2027-03-14', clock: '23:30' };
    expect(texts(sent(phone, 'Any last advice?', late))).toEqual([RACE.text]);
    const next = { ...NOW, at: '2027-03-15T05:01:00.000Z', day: addDays('2027-03-14', 1), clock: '00:01' };
    expect(sent(phone, 'Any last advice?', next)).toEqual([]);
  });

  it('[COACH-021] what went along is marked as used now', async () => {
    await remembers(phone, EARLY, SHOULDER);
    setClock(at('11:00'));
    await edits(phone, (page) => page.used([EARLY.id]));
    expect(shown(phone)).toEqual([{ ...EARLY, lastUsedAt: at('11:00') }, SHOULDER]);
  });
});

describe('two phones of one person', () => {
  let first: Phone;
  let second: Phone;
  beforeEach(async () => {
    ({ first, second } = await twoPhones(db));
    setClock(at('08:00'));
    await remembers(first, EARLY, SHOULDER);
    await settle(first, second);
  });
  const both = () => [first, second];

  it('[COACH-021] what one remembers is shown on the other', async () => {
    expect(shown(second)).toEqual([EARLY, SHOULDER]);
  });

  it('[COACH-021] what is fixed on one is what both show and send', async () => {
    setClock(at('10:00'));
    await edits(second, (page) => page.fix(EARLY.id, 'Trains at 19:00, after work'));
    await settle(first, second);
    for (const phone of both()) {
      expect(texts(shown(phone))).toEqual(['Trains at 19:00, after work', SHOULDER.text]);
      expect(texts(sent(phone))).toEqual(['Trains at 19:00, after work', SHOULDER.text]);
    }
  });

  it('[COACH-021] what is forgotten without signal is gone there at once, and everywhere after the next sync', async () => {
    first.network.offline = true;
    setClock(at('10:00'));
    await edits(first, (page) => page.forget(EARLY.id));
    await first.sync();
    expect(shown(first)).toEqual([SHOULDER]);
    expect(placesWith(EARLY.text, first)).not.toContainEqual(expect.stringMatching(/^phone/));

    first.network.offline = false;
    await settle(first, second);
    for (const phone of both()) {
      expect(shown(phone)).toEqual([SHOULDER]);
      expect(texts(sent(phone))).toEqual([SHOULDER.text]);
    }
    expect(placesWith(EARLY.text, first, second)).toEqual([]);
    expect(heldBy(first)).toEqual(heldBy(second));
  });

  it('[COACH-021] Forget everything on one leaves none on either, and none in the backup', async () => {
    setClock(at('10:00'));
    await edits(second, (page) => page.forgetAll());
    await settle(second, first);
    for (const phone of both()) {
      expect(shown(phone)).toEqual([]);
      expect(sent(phone)).toEqual([]);
    }
    for (const { text } of [EARLY, SHOULDER]) expect(placesWith(text, first, second)).toEqual([]);
    expect(Object.keys((await first.backup()).bodies).filter((id) => id.startsWith('coach_memory'))).toEqual([]);
  });

  /** The second phone does not know yet, and a message goes out with the old copy. That is no edit, so it wins nothing. */
  describe.each([
    ['the phone that knows', (a: Phone, b: Phone) => [a, b]],
    ['the phone that does not', (a: Phone, b: Phone) => [b, a]],
  ])('when the other phone used it later, and %s syncs first', (_, order) => {
    it('[COACH-021] what was forgotten does not come back', async () => {
      setClock(at('10:00'));
      await edits(first, (page) => page.forget(EARLY.id));
      setClock(at('11:00'));
      await edits(second, (page) => page.used([EARLY.id, SHOULDER.id]));
      setClock(at('12:00'));
      await settle(...order(first, second));
      for (const phone of both()) expect(texts(shown(phone))).toEqual([SHOULDER.text]);
      expect(placesWith(EARLY.text, first, second)).toEqual([]);
    });

    it('[COACH-021] what was fixed keeps its new words', async () => {
      setClock(at('10:00'));
      await edits(first, (page) => page.fix(EARLY.id, 'Trains at 19:00, after work'));
      setClock(at('11:00'));
      await edits(second, (page) => page.used([EARLY.id]));
      setClock(at('12:00'));
      await settle(...order(first, second));
      for (const phone of both()) expect(texts(shown(phone))).toEqual(['Trains at 19:00, after work', SHOULDER.text]);
      expect(placesWith(EARLY.text, first, second)).toEqual([]);
    });
  });
});

/**
 * A card holds a whole copy of the memory it came with, and What it changed shows it. DELETE /v1/entries already takes such
 * a card out with the kind it holds, and so does this. Whether the chat's own words go too is a question to the owner.
 */
describe('the cards that memories came with', () => {
  it.each<[string, (page: ReturnType<MemoryApi['memoryEdits']>) => void, readonly string[]]>([
    ['one is forgotten, its card goes and the other stays', (page) => page.forget(EARLY.id), ['card-2']],
    ['everything is forgotten, all of them go', (page) => page.forgetAll(), []],
  ])('[COACH-021] when %s, on both phones and in the backup', async (_, act, left) => {
    const { first, second } = await twoPhones(db);
    await remembers(first, EARLY, SHOULDER);
    const cards = [cardOf('card-1', EARLY), cardOf('card-2', SHOULDER)];
    await holds(
      first,
      cards.map((c) => ['change', c.id, c.at, c] as const),
    );
    await settle(first, second);
    expect(second.records('change')).toHaveLength(2);

    setClock(at('10:00'));
    await edits(first, act);
    await settle(first, second);
    for (const phone of [first, second])
      expect(
        phone
          .records('change')
          .filter((r) => !r.deleted)
          .map((r) => r.id),
      ).toEqual(left);
    expect(placesWith(EARLY.text, first, second)).toEqual([]);
  });
});
