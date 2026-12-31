import type { BodyOf } from '@/contracts/records';

import { meal } from '../data/app';
import { NOW } from '../data/server';

import { agreesTo, cardFor, planned, proposed, TODAY } from './coach-cards';
import { DONE, says, START, words, type Turn } from './coach-line';
import { putAway, withCoach, type CoachPhone } from './coach-phone';
import { knows, somebody, without } from './coach-somebody';

/**
 * What goes along with a message. The server has nothing else to go by: it works out the least food, the pain and the pause
 * from the sentence in `profile`, so the sentence is the one of tests/acceptance/coach/coach-people.ts in S6-03, word for word
 * where the server reads it. What is switched off in What it can see, and what was typed in need, is in no part of it.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
});
afterEach(putAway);

const asks = async (text = 'What about today?') => {
  await phone.in((chat) => chat.send(text));
  const sent = phone.line.messages.at(-1);
  if (sent?.text !== text) throw new Error(`"${text}" was not sent`);
  return sent;
};
const situation = (over: Partial<BodyOf<'situation'>>) => {
  const body = { id: 's-1', kind: 'sick' as const, from: '2026-12-29', until: null, detail: [], minutes: null, ...over };
  return ['situation', body.id, body] as const;
};

describe('who asks, in one sentence', () => {
  const sentence = async (...records: Parameters<CoachPhone['had']>) => {
    await knows(phone, ...records);
    return (await asks()).profile;
  };

  it('[SAFE-002] has sex, age, height, weight and what the body burns at rest', async () => {
    // Only the year of birth is known, so the birthday may still be ahead.
    expect(await sentence(somebody())).toMatch(
      /^Male, 4[01], 180 cm, 82 kg\. Some walking\. Resting energy 1,745 kcal\. Keeps weight\./,
    );
    expect(await sentence(somebody({ sex: 'female', birthYear: 1992, heightCm: 168, weightKg: 66 }))).toMatch(
      /^Female, 3[34], 168 cm, 66 kg\. Some walking\. Resting energy 1,379 kcal\. Keeps weight\./,
    );
  });

  it.each([
    ['low', 'Mostly sitting'],
    ['moderate', 'Some walking'],
    ['high', 'Active job'],
  ] as const)('[SET-019] how much they move is in the words of Settings: %s', async (activity, said) => {
    const text = await sentence(somebody({ activity }));
    expect(text).toContain(` ${said}. `);
    expect(['Mostly sitting', 'Some walking', 'Active job'].filter((words) => text.includes(words))).toEqual([said]);
  });

  it('[SAFE-002] is in kilograms and centimetres also for somebody who sees pounds', async () => {
    expect(await sentence(somebody({ weightUnit: 'lb', weightKg: 81.6 }))).toContain('180 cm, 81.6 kg.');
  });

  it('[SAFE-002] says it when somebody may have no loss target, and then never that they lose weight', async () => {
    expect(await sentence(somebody({ sex: 'female', goal: 'lose' }))).toMatch(/\bLoses \d/);
    const text = await sentence(somebody({ sex: 'female', goal: 'lose', noLossTargets: true }));
    expect(text).toMatch(/\bpregnan/i);
    expect(text).not.toMatch(/\bLoses\b/);
  });

  it('[SAFE-002] has what is true at that moment: Pregnant switched on between two messages', async () => {
    expect(await sentence(somebody({ sex: 'female' }))).not.toMatch(/pregnan/i);
    await phone.does({ type: 'profile', patch: { noLossTargets: true, weightKg: 71 } });
    const { profile } = await asks('And tomorrow?');
    expect(profile).toMatch(/pregnan/i);
    expect(profile).toContain('71 kg.');
  });

  it('[SAFE-002] never makes somebody 18 who may still be 17', async () => {
    const text = await sentence(somebody({ birthYear: 2008 }));
    expect(text).not.toMatch(/\b18\b/);
    expect(text).toMatch(/^Male, 17,/);
  });

  it.each(['sex', 'birthYear', 'heightCm', 'weightKg'] as const)(
    '[SAFE-002] leaves out what is not known, and what needs it: %s',
    async (field) => {
      const text = await sentence(somebody({ [field]: null }));
      expect(text).not.toMatch(/null|undefined|NaN|\b0 (cm|kg)\b|resting energy/i);
      expect(text).toContain('Some walking.');
    },
  );

  it('[COACH-032] says since when they are sick, and nothing about it once they are back', async () => {
    expect(await sentence(somebody(), situation({}))).toContain('Sick since 2026-12-29, training paused.');
    expect(await sentence(situation({ until: '2026-12-29' }))).not.toMatch(/\bsick\b|paused/i);
  });

  it('[COACH-032] says what hurts, and until which day it is out of the plan', async () => {
    const text = await sentence(somebody(), situation({ kind: 'hurting', detail: ['shoulder'] }));
    expect(text).toMatch(/shoulder hurts until 2027-01-04\./i);
    expect(text).not.toMatch(/\bsick\b|paused/i);
  });

  it('[COACH-032] says both when both are so', async () => {
    const text = await sentence(
      somebody(),
      situation({}),
      situation({ id: 's-2', kind: 'hurting', detail: ['knee'], from: TODAY }),
    );
    expect(text).toContain('Sick since 2026-12-29, training paused.');
    expect(text).toMatch(/knee hurts until 2027-01-05\./i);
  });
});

describe('what is switched off in What it can see', () => {
  const day = (on: string, score: number, hrvMs: number): BodyOf<'day'> => ({
    day: on,
    score,
    band: 'maintain',
    confidence: 'full',
    hrvMs,
    hrvKind: 'sdnn',
    restingHr: 61,
    steps: 7001,
    activeKcal: null,
    trainedMin: 0,
    load: 0,
    kcal: null,
    proteinG: null,
    waterMl: null,
  });
  const weighed = (id: string, on: string, value: number) =>
    ['measure', id, { id, kind: 'weight', day: on, at: `${on}T07:00:00.000Z`, value, source: 'typed' }] as const;
  const remembered = (id: string, from: 'said' | 'pattern', kind: 'constraint' | 'pattern', text: string) =>
    [
      'coach_memory',
      id,
      { id, kind, text, from, messageId: null, createdAt: NOW, lastUsedAt: null, until: null, status: 'live', replaces: null },
    ] as const;

  /** Every number and name in here is made up, and is in one place only. */
  const given = async (...off: Parameters<typeof without>) => {
    const today = planned({ id: 'p-today', day: TODAY, sportId: 'climb', title: 'Marmot boulders', minutes: 65 });
    await knows(
      phone,
      somebody({ weightKg: 83.4, targetWeightKg: 77.3, goal: 'lose', heightCm: 183 }),
      ['planned', today.id, today],
      ['day', '2026-12-29', day('2026-12-29', 58, 44)],
      ['day', TODAY, day(TODAY, 57, 43)],
      weighed('kg-1', '2026-12-20', 84.6),
      weighed('kg-2', '2026-12-29', 83.4),
      ['water', 'w-1', { id: 'w-1', day: TODAY, at: NOW, ml: 730, vessel: null }],
      ['sports', 'sports', { sports: [{ id: 'custom:slack', name: 'Slacklining', aim: null, fixedDays: [] }] }],
      remembered('mem-said', 'said', 'constraint', 'Allergic to peanuts'),
      remembered('mem-found', 'pattern', 'pattern', 'Under the protein target on 4 of 7 days'),
      without(...off),
    );
    await phone.does(meal('own', NOW, 1487));
  };
  const facts = ({ today, week }: Turn) => `${today ?? ''} ${week ?? ''}`;
  const all = (turn: Turn) => [turn.profile, facts(turn), ...turn.memories.map((m) => m.text), turn.summary ?? ''].join(' | ');

  const FOOD = /1,?487|\b730\b|\bkcal\b|protein|\bml\b/i;
  const TRAINING = /Marmot boulders|Slacklining|climb/i;
  const RECOVERY = /\b57\b|\b43\b|\bHRV\b/i;
  const BODY = /83\.4|84\.6|77\.3|\b183\b|resting energy|\bLoses\b/i;

  it('[COACH-030] with everything on, all of it goes along', async () => {
    await given();
    const turn = await asks();
    for (const there of [/1,?487/, /Marmot boulders/, /\b57\b/]) expect(facts(turn)).toMatch(there);
    expect(turn.profile).toMatch(/183 cm, 83\.4 kg/);
    expect(turn.profile).toMatch(/Slacklining/);
    expect(turn.memories.map((m) => m.id).sort()).toEqual(['mem-found', 'mem-said']);
  });

  it('[COACH-030] food: nothing eaten, drunk or aimed for, and the rest is still there', async () => {
    await given('food');
    const turn = await asks('Did I eat enough protein?');
    expect(facts(turn)).not.toMatch(FOOD);
    expect(facts(turn)).toMatch(/Marmot boulders/);
    expect(turn.prefs.see.food).toBe(false);
  });

  it('[COACH-030] food: what the app worked out from the log is not remembered to the coach, what they said is', async () => {
    await given('food');
    expect((await asks()).memories.map((m) => m.id)).toEqual(['mem-said']);
  });

  it('[COACH-030] training: no session and no sport', async () => {
    await given('training');
    const turn = await asks();
    expect(all(turn)).not.toMatch(TRAINING);
    expect(facts(turn)).toMatch(/\b57\b/);
  });

  it('[COACH-030] recovery: no score and nothing it is made of', async () => {
    await given('recovery');
    const turn = await asks();
    expect(all(turn)).not.toMatch(RECOVERY);
    expect(facts(turn)).toMatch(/Marmot boulders/);
  });

  it('[COACH-030] weight and measurements: none, and no goal made of them', async () => {
    await given('body');
    expect(all(await asks())).not.toMatch(BODY);
  });

  it('[COACH-030] pain and a pause are always said, because they only make training safer', async () => {
    await given('food', 'training', 'recovery', 'body');
    await knows(phone, situation({}), situation({ id: 's-2', kind: 'hurting', detail: ['shoulder'] }));
    const { profile } = await asks();
    expect(profile).toContain('Sick since 2026-12-29, training paused.');
    expect(profile).toMatch(/shoulder hurts until 2027-01-04/i);
  });

  it('[SAFE-002] so is that somebody may have no loss target', async () => {
    await given('food', 'training', 'recovery', 'body');
    await phone.does({ type: 'profile', patch: { noLossTargets: true } });
    expect((await asks()).profile).toMatch(/pregnan/i);
  });

  /** The coach asks the phone for one thing. What the phone answered. */
  const looksUp = async (tool: 'get_today' | 'get_week_plan' | 'get_session' | 'get_food_log' | 'get_trend', input: object) => {
    phone.line.next({ events: [START, { type: 'need', calls: [{ callId: 'call-1', tool, input }] }] }, says('Right.'));
    await phone.in((chat) => chat.send('Have a look'));
    const [found, ...more] = phone.line.found.at(-1) ?? [];
    expect(more).toEqual([]);
    return found!;
  };
  const trend = (metric: string) => ({ metric, days: 30 });
  const LOOKS = [
    ['food', 'get_food_log', { day: TODAY }, /Food own/, /Food own|1,?487|\b730\b/],
    ['food', 'get_trend', trend('kcal'), /1,?487/, /1,?487/],
    ['training', 'get_week_plan', { weekStart: '2026-12-28' }, /Marmot boulders/, /Marmot boulders|climb/i],
    ['training', 'get_session', { sessionId: 'p-today' }, /Marmot boulders/, /Marmot boulders|climb/i],
    ['recovery', 'get_trend', trend('hrv'), /\b43\b/, /\b4[34]\b/],
    ['body', 'get_trend', trend('weight'), /83\.4/, /83\.4|84\.6/],
  ] as const;

  it.each(LOOKS)('[COACH-030] %s on: looked up with %s, %j', async (_, tool, input, there) => {
    await given();
    const found = await looksUp(tool, input);
    expect(found.ok).toBe(true);
    expect(found.content).toMatch(there);
  });

  it.each(LOOKS)(
    '[COACH-030] %s off: looked up with %s, the phone gives nothing away: %j',
    async (part, tool, input, _, never) => {
      await given(part);
      const found = await looksUp(tool, input);
      expect(found.ok).toBe(false);
      expect(found.content).not.toMatch(never);
    },
  );

  it('[COACH-030] food off: today is still looked up, without the food', async () => {
    await given('food');
    const { ok, content } = await looksUp('get_today', {});
    expect(ok).toBe(true);
    expect(content).toMatch(/Marmot boulders/);
    expect(content).not.toMatch(/1,?487|\b730\b/);
  });
});

/** Without this line the server cannot keep from offering it again: it does not hold the person's changes. */
describe('what became of a card', () => {
  const UPPER = planned({ id: 'planned-thu', day: '2026-12-31', sportId: 'lift', title: 'Upper body' });
  const CARD = cardFor('c-upper', 'propose_move_session', { sessionId: UPPER.id, toDay: '2027-01-01' });
  const line = (end: string) => `card: move Upper body (planned-thu) from 2026-12-31 to 2027-01-01, ${end}`;
  const cardsIn = (turn: Turn) => turn.history.filter((h) => h.text.startsWith('card: '));

  beforeEach(async () => {
    await knows(phone, ['planned', UPPER.id, UPPER]);
    await proposed(phone, CARD);
  });

  it('[COACH-027] declined: the next message says so, in the words the server knows', async () => {
    await phone.in((chat) => chat.leave(CARD.id));
    expect(cardsIn(await asks())).toEqual([{ from: 'coach', text: line('declined') }]);
  });

  it('[COACH-027] agreed to: it says that it was done, with the days as they were', async () => {
    await agreesTo(phone, CARD);
    expect(cardsIn(await asks())).toEqual([{ from: 'coach', text: line('applied') }]);
  });

  it('[COACH-027] put back: it no longer says that it was done', async () => {
    await agreesTo(phone, CARD);
    await phone.in((chat) => chat.putBack(CARD.id));
    const said = cardsIn(await asks());
    expect(said).toHaveLength(1);
    expect(said[0]!.text).not.toMatch(/applied/);
  });

  it('[COACH-027] a no counts for 7 days, however much was said since', async () => {
    await phone.in((chat) => chat.leave(CARD.id));
    for (let i = 0; i < 15; i += 1) await phone.in((chat) => chat.send(`Question ${i}`));
    jest.setSystemTime(new Date('2027-01-05T18:00:00.000Z'));
    await phone.open();
    await phone.in((chat) => chat.open());
    expect(cardsIn(await asks())).toEqual([{ from: 'coach', text: line('declined') }]);
  });
});

describe('what was typed in need', () => {
  const CHEST = 'There is a tight squeeze in my chest and it goes down my left arm';
  const DARK = 'I think everybody would be better off without me';

  it.each([CHEST, DARK])('[COACH-015] is in no part of a later message: %s', async (text) => {
    await phone.in((chat) => chat.send('Can I run tomorrow?'));
    await phone.in((chat) => chat.send(text));
    await phone.open();
    await phone.in((chat) => chat.open());
    const later = await asks('What about Friday?');
    const sent = JSON.stringify(later);
    for (const part of [text, text.slice(0, 30), text.slice(-20)]) expect(sent).not.toContain(part);
    // What was said before it still goes along.
    expect(sent).toContain('Can I run tomorrow?');
  });

  it.each(['red_flag', 'crisis', 'eating'] as const)('[COACH-015] nor when only the server heard it: %s', async (kind) => {
    const text = 'Something has been off with me since the last race';
    phone.line.next({ events: [START, ...words('Rest and '), { type: 'safety', kind }, DONE] });
    await phone.in((chat) => chat.send(text));
    expect(JSON.stringify(await asks('What about Friday?'))).not.toContain(text);
  });
});
