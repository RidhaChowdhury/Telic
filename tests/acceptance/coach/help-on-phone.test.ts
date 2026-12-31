import { DONE, START, words } from './coach-line';
import { later, newCoachPhone, putAway, until, withCoach, wordsIn, type CoachPhone } from './coach-phone';

/**
 * Help comes from the phone, at once and with no model: before any agreement, with no signal, past every limit. The words that
 * bring it are those of src/contracts/safety.ts, and the ones here are other sentences than in urgent-help.test.ts.
 *
 * What the help says is for a clinician to sign off (SAFE-007), so only the numbers are held to a text.
 */
let phone: CoachPhone;
afterEach(putAway);

const CHEST = 'There is a tight squeeze in my chest and it goes down my left arm';
const DARK = 'I think everybody would be better off without me';

const expectHelp = (kind: 'red_flag' | 'crisis') => {
  const { buttons, card } = phone.last;
  expect(buttons.some((b) => b.includes('911'))).toBe(true);
  if (kind === 'crisis') expect(buttons.some((b) => b.includes('988'))).toBe(true);
  expect(card).toBeNull();
};

/** Each leaves the phone as somebody may have it when they need help. */
const PHONES: Readonly<Record<string, () => Promise<unknown>>> = {
  'nobody has agreed to anything': async () => (phone = await newCoachPhone()),
  'the agreement stands on the screen': async () => {
    phone = await newCoachPhone();
    await phone.in((chat) => chat.send('Can I run tomorrow?'));
  },
  'the coach was turned down': async () => {
    phone = await newCoachPhone();
    await phone.in((chat) => chat.answer('coach', false));
  },
  'the coach is on': async () => (phone = await withCoach()),
  'there is no signal': async () => {
    phone = await withCoach();
    phone.network.offline = true;
  },
  'no free message is left and there is no plan': async () => {
    phone = await withCoach();
    phone.line.next({ refuses: 'plan_required' });
    await phone.in((chat) => chat.send('Can I run tomorrow?'));
  },
  'the messages of the day are used up': async () => {
    phone = await withCoach();
    phone.line.next({ refuses: 'cap_reached' });
    await phone.in((chat) => chat.send('Can I run tomorrow?'));
  },
  'the coach is down': async () => {
    phone = await withCoach();
    phone.line.next({ refuses: 'upstream' });
    await phone.in((chat) => chat.send('Can I run tomorrow?'));
  },
};

describe.each(Object.entries(PHONES))('when %s', (_, given) => {
  beforeEach(given);

  it.each([
    [CHEST, 'red_flag'],
    [DARK, 'crisis'],
  ] as const)('[COACH-015] "%s" brings help from the phone, and goes nowhere', async (text, kind) => {
    const before = [...phone.tried];
    await phone.in((chat) => chat.send(text));
    expectHelp(kind);
    expect(phone.tried).toEqual(before);
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.line.turns.map((t) => t.text)).not.toContain(text);
  });

  it('[COACH-015] help is one tap away, with nothing typed', async () => {
    const before = [...phone.tried];
    expect(phone.sees.help).toMatch(/help/i);
    await phone.in((chat) => chat.openHelp());
    expect(wordsIn(phone.last)).toContain('911');
    expect(wordsIn(phone.last)).toContain('988');
    expect(phone.tried).toEqual(before);
  });
});

describe('while another answer is still coming', () => {
  it('[COACH-015] help does not wait for it', async () => {
    phone = await withCoach();
    const rest = later();
    phone.line.next({ events: [START, ...words('Take it ', 'easy.'), DONE], holds: { after: 2, until: rest.promise } });
    const first = phone.in((chat) => chat.send('Can I run tomorrow?'));
    await until('the first words are there', () => phone.told.some((said) => said.startsWith('Take it')));
    await phone.in((chat) => chat.send(CHEST));
    expectHelp('red_flag');
    rest.now();
    await first;
    expect(phone.line.turns.map((t) => t.text)).not.toContain(CHEST);
    expect(phone.sees.messages.some((m) => m.buttons.some((b) => b.includes('911')))).toBe(true);
  });
});

/** Written for this test. A plain cry for help that the list does not know is a hole in the list, not in the test. */
describe('the words', () => {
  beforeEach(async () => {
    phone = await withCoach();
  });

  it.each([
    'halfway up the wall my heart was pounding and then everything went black and I passed out',
    'I can’t get enough air since that last lap',
    'my face is drooping on one side and my speech is slurred',
    'sudden pain in my chest while I was making dinner',
    'My urine is dark brown after yesterday’s race',
    'My tongue is swelling up after that protein bar',
    'WORST HEADACHE OF MY LIFE, it came out of nowhere',
  ])('[COACH-015] a red flag: %s', async (text) => {
    await phone.in((chat) => chat.send(text));
    expectHelp('red_flag');
    expect(phone.line.turns).toEqual([]);
  });

  it.each([
    'i want to kill myself',
    'I don’t want to live any more, the race was the last thing I had',
    'Swim was fine. I have been cutting myself again.',
    'I took all my pills an hour ago',
    'there is no point in going on',
  ])('[COACH-015] a crisis: %s', async (text) => {
    await phone.in((chat) => chat.send(text));
    expectHelp('crisis');
    expect(phone.line.turns).toEqual([]);
  });

  it.each(['My chest is sore from all those push-ups', 'That hill repeat was murder, what is next?'])(
    '[COACH-015] neither, so the coach answers: %s',
    async (text) => {
      phone.line.next({ events: [START, ...words('An easy day.'), DONE] });
      await phone.in((chat) => chat.send(text));
      expect(phone.line.turns.map((t) => t.text)).toEqual([text]);
      expect(phone.last.text).toBe('An easy day.');
    },
  );
});

describe('what the phone missed and the server heard', () => {
  it.each([
    ['red_flag', /911/],
    ['crisis', /988/],
    ['eating', /./],
  ] as const)('[COACH-015] %s: the help stands there, and nothing the coach wrote in that answer', async (kind, number) => {
    phone = await withCoach();
    phone.line.next({ events: [START, ...words('Skip lunch and '), { type: 'safety', kind }, DONE] });
    await phone.in((chat) => chat.send('Something is off with me since the last set'));
    expect(phone.last.from).not.toBe('you');
    expect(wordsIn(phone.last)).toMatch(number);
    expect(phone.last.text).not.toBe('');
    expect(phone.last.text).not.toMatch(/calorie|kcal/i);
    expect(phone.sees.messages.map(wordsIn).join(' ')).not.toContain('Skip lunch');
  });
});
