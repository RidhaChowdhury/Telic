import { CoachMessage } from '@/contracts/entities/coach';

import { CLIMB, proposed, RUN, SWAP_DAYS } from './coach-cards';
import { DONE, says, START, words } from './coach-line';
import { later, newCoachPhone, putAway, until, withCoach, type CoachPhone } from './coach-phone';

let phone: CoachPhone;
afterEach(putAway);

const RECOVERY = { kind: 'recovery', id: '2026-12-30', label: 'Recovery 62' };

describe('one chat, opened from anywhere', () => {
  beforeEach(async () => {
    phone = await withCoach();
    phone.line.next(says('Climb as planned.'));
    await phone.in((chat) => chat.send('What about today?'));
  });

  it('[COACH-001] from Recovery it is the same chat, at its end, and says what it is about', async () => {
    const before = phone.sees.messages.map((m) => m.id);
    await phone.in((chat) => chat.open({ about: RECOVERY }));
    expect(phone.sees.messages.map((m) => m.id)).toEqual(before);
    expect(phone.last.text).toBe('Climb as planned.');
    expect(phone.sees.at).toBeNull();
    expect(phone.sees.about).toBe('About Recovery 62');
  });

  it('[COACH-001] the coach is told what the question is about, and only that one', async () => {
    await phone.in((chat) => chat.open({ about: RECOVERY }));
    await phone.in((chat) => chat.send('Why?'));
    await phone.in((chat) => chat.open());
    expect(phone.sees.about).toBe('');
    await phone.in((chat) => chat.send('And tomorrow?'));
    expect(phone.line.messages.map((t) => [t.text, t.about?.id ?? null])).toEqual([
      ['What about today?', null],
      ['Why?', RECOVERY.id],
      ['And tomorrow?', null],
    ]);
  });

  it('[COACH-001] after a new start it is all still there, in its order', async () => {
    await phone.open();
    await phone.in((chat) => chat.open());
    expect(phone.sees.messages.filter((m) => m.text && m.from !== 'system').map((m) => m.text)).toEqual([
      'What about today?',
      'Climb as planned.',
    ]);
  });
});

describe('it says it is AI and not a clinician', () => {
  const ALWAYS = [/\bAI\b/, /not a (clinician|doctor)/i];
  const STATES: Readonly<Record<string, () => Promise<unknown>>> = {
    'before anybody agreed': async () => (phone = await newCoachPhone()),
    'while it asks': async () => {
      phone = await newCoachPhone();
      await phone.in((chat) => chat.send('Can I run tomorrow?'));
    },
    'when it is off': async () => {
      phone = await newCoachPhone();
      await phone.in((chat) => chat.answer('coach', false));
    },
    'with nothing said yet': async () => (phone = await withCoach()),
    'with an answer': async () => {
      phone = await withCoach();
      await phone.in((chat) => chat.send('Can I run tomorrow?'));
    },
    'with a card': async () => {
      phone = await withCoach();
      await phone.had(['planned', CLIMB.id, CLIMB], ['planned', RUN.id, RUN]);
      await proposed(phone, SWAP_DAYS);
    },
    'with help on the screen': async () => {
      phone = await withCoach();
      await phone.in((chat) => chat.openHelp());
    },
    'without a signal': async () => {
      phone = await withCoach();
      phone.network.offline = true;
      await phone.in((chat) => chat.send('Can I run tomorrow?'));
    },
    'when the coach is down': async () => {
      phone = await withCoach();
      phone.line.next({ refuses: 'upstream' });
      await phone.in((chat) => chat.send('Can I run tomorrow?'));
    },
  };

  it.each(Object.entries(STATES))('[COACH-022] %s', async (_, given) => {
    await given();
    for (const words of ALWAYS) expect(phone.sees.ai).toMatch(words);
  });

  it('[COACH-022] while an answer comes', async () => {
    phone = await withCoach();
    const rest = later();
    phone.line.next({ events: [START, ...words('Climb ', 'as planned.'), DONE], holds: { after: 2, until: rest.promise } });
    const answered = phone.in((chat) => chat.send('What about today?'));
    await until('the first words are there', () => phone.told.length > 0);
    for (const words of ALWAYS) expect(phone.sees.ai).toMatch(words);
    rest.now();
    await answered;
  });
});

/** 400 messages over 200 days, the oldest first. Four of them have to do with sleep. */
describe('searching 400 messages', () => {
  const SLEEP: Readonly<Record<number, string>> = {
    1: 'You slept 5 hours 50.',
    2: 'Does Sleep count more than HRV?',
    203: 'Bedtime 22:30 gives you more SLEEP before the race.',
    398: 'Is one bad sleep a problem?',
  };
  const id = (n: number) => `m-${String(n).padStart(3, '0')}`;
  const ALL = Array.from({ length: 400 }, (_, i) => i + 1).map((n) =>
    CoachMessage.parse({
      id: id(n),
      at: new Date(Date.UTC(2026, 5, 1, 12, n * 12 * 60)).toISOString(),
      turnId: `t-${Math.ceil(n / 2)}`,
      from: n % 2 ? 'coach' : 'you',
      kind: 'text',
      text: SLEEP[n] ?? (n === 77 ? 'It is 100% fine, "easy" means easy. Früh übt sich.' : `Climbing note ${n}`),
      about: null,
      changeId: null,
      origin: n % 2 ? null : 'typed',
      tier: n % 2 ? 'full' : null,
      status: 'sent',
    }),
  );
  const search = (text: string) => phone.in((chat) => chat.search(text));

  beforeEach(async () => {
    phone = await newCoachPhone();
    await phone.had(...ALL.map((m) => ['coach_message', m.id, m] as const));
    await phone.in((chat) => chat.open());
  });

  it('[COACH-001] the chat opens at its end', () => {
    expect(phone.last.id).toBe(id(400));
    expect(phone.sees.at).toBeNull();
  });

  it('[COACH-035] finds it in all of them, also the oldest, however it is written', async () => {
    const found = await search('sleep');
    expect(found.map((m) => m.id)).toEqual([id(398), id(203), id(2)]);
    expect((await search('slept')).map((m) => m.text)).toEqual([SLEEP[1]]);
  });

  it.each([2, 203, 398])('[COACH-035] a tap on a result opens the chat at that message: number %i', async (n) => {
    await phone.in((chat) => chat.open({ at: id(n) }));
    expect(phone.sees.at).toBe(id(n));
    expect(phone.sees.messages.map((m) => m.id)).toContain(id(n));
    expect(phone.message(SLEEP[n]!).text).toBe(SLEEP[n]);
    // In the chat, with what was said around it.
    expect(phone.sees.messages.map((m) => m.id)).toEqual(expect.arrayContaining([id(n - 1), id(n + 1)]));
  });

  it('[COACH-035] opened again after that, the chat is at its end', async () => {
    await phone.in((chat) => chat.open({ at: id(2) }));
    await phone.in((chat) => chat.open());
    expect(phone.last.id).toBe(id(400));
    expect(phone.sees.at).toBeNull();
  });

  it.each(['100%', '"easy"', 'früh'])('[COACH-035] signs and other letters are looked for as they are: %s', async (text) => {
    expect((await search(text)).map((m) => m.id)).toEqual([id(77)]);
  });

  it.each(['swimming', '"', '*', '', '   '])('[COACH-035] nothing found is an empty list, never an error: %j', async (text) => {
    expect((await search(text)).map((m) => m.id).filter((found) => found !== id(77))).toEqual([]);
  });

  it('[COACH-035] works without a signal and sends nothing', async () => {
    phone.network.offline = true;
    expect(await search('sleep')).toHaveLength(3);
    expect(phone.tried).toEqual([]);
  });
});
