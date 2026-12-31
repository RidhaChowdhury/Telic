import { checkBody } from '@/contracts/records';

import { addDays, startOfDay } from '../../dates';
import type { DayMetrics, Night } from '../../types';
import {
  alwaysHere,
  cardToShow,
  choiceId,
  lighterVersion,
  makeChoice,
  pickCard,
  sleepCard,
  theCall,
  todaysSession,
  type DayChoice,
  type Offer,
  type Open,
  type Planned,
  type TodayInput,
} from '..';

/** A Wednesday. Tests of the criteria are in tests/acceptance/today; these are the rules of the spec that have no criterion. */
const DAY = '2026-12-16';
const at = (clock: string, day = DAY) => {
  const d = startOfDay(day);
  d.setHours(Number(clock.slice(0, 2)), Number(clock.slice(3)), 0, 0);
  return d;
};
const plan = (over: Partial<Planned> = {}): Planned => ({
  id: 'swim',
  day: DAY,
  order: 0,
  sportId: 'swim',
  routineId: null,
  title: 'Swim',
  style: 'drills',
  minutes: 60,
  effort: 'moderate',
  fixed: false,
  status: 'planned',
  offer: null,
  ...over,
});
const SOCCER = plan({ id: 'soccer', sportId: 'soccer', title: 'Practice', order: 1 });
const sport = (id: string, name: string) => ({ id, name, aim: null, fixedDays: [] });
const day = (over: Partial<TodayInput> = {}): TodayInput => ({
  now: at('13:00'),
  sports: [sport('swim', 'Swimming'), sport('soccer', 'Soccer')],
  planned: [plan()],
  choices: [],
  usualMin: { swim: 18 * 60, soccer: 19 * 60 },
  openSession: null,
  situations: [],
  checkIns: [],
  pro: true,
  band: 'maintain',
  feel: null,
  healthConnected: true,
  opens: [],
  place: null,
  placeCards: [],
  openedFrom: null,
  settings: {},
  ...over,
});
const card = (over: Partial<TodayInput>) => pickCard(day(over)).card;

const GYM = { id: 'gym-1', name: 'the gym', kind: 'gym' } as const;
const opens = (screen: string, daysAgo: readonly number[], placeId: string | null = null): Open[] =>
  daysAgo.map((ago) => ({
    at: at('13:00', addDays(DAY, -ago)).toISOString(),
    minute: 13 * 60,
    screen,
    first: true,
    dayKind: 'training',
    placeId,
  }));
const HABIT = [1, 2, 3, 4, 5];
const hurting = (from: string, until: string | null = null) => ({
  id: 'h',
  kind: 'hurting' as const,
  from,
  until,
  detail: ['shoulder'],
  minutes: null,
});
const SICK = { ...hurting(DAY), id: 's', kind: 'sick' as const };
const offer = (over: Partial<Offer> = {}): Offer => ({
  title: 'Easy laps',
  style: null,
  minutes: 35,
  effort: 'easy',
  reason: 'A shorter one',
  from: 'coach',
  ...over,
});

describe('a card that was asked for from outside', () => {
  const from = (name: string, clock = '12:59') => ({ card: name, at: at(clock).toISOString() });

  it('shows for a minute, unless there is nothing in it', () => {
    expect(pickCard(day({ openedFrom: from('recovery') }))).toMatchObject({
      card: 'recovery',
      reason: 'This morning',
      ask: null,
    });
    expect(card({ openedFrom: from('recovery', '12:58') })).toBe('day');
    expect(card({ openedFrom: from('recovery', '13:01') })).toBe('day');
    expect(card({ openedFrom: from('session'), planned: [plan({ status: 'done' })] })).toBe('day');
    expect(card({ openedFrom: from('something new') })).toBe('day');
  });

  it('takes the place of the card on the screen', () => {
    const shown = { card: 'day', awaySince: at('12:55').toISOString() };
    expect(cardToShow(shown, day({ openedFrom: from('session') })).card).toBe('session');
  });
});

describe('something that hurts', () => {
  it('is asked about a week later, until it is answered', () => {
    expect(card({ situations: [hurting('2026-12-10')] })).toBe('day');
    expect(card({ situations: [hurting('2026-12-09')] })).toBe('hurting');
    expect(card({ situations: [hurting('2026-12-01', DAY)] })).toBe('hurting');
    expect(card({ situations: [hurting('2026-12-01', '2026-12-15')] })).toBe('day');
  });

  it.each(['push', 'maintain', null] as const)('never asks for more and offers the easier version, with the band %s', (band) => {
    const sore = day({ band, situations: [hurting('2026-12-15')] });
    expect(theCall(sore)).toBe('Easier is an option.');
    expect(todaysSession(sore)).toMatchObject({
      session: plan(),
      selected: 'full',
      offered: true,
      lighter: { reason: 'Something hurts' },
    });
  });

  it('does so for as long as it goes on, and for the version that the plan holds because of it', () => {
    expect(theCall(day({ band: 'push', situations: [hurting('2026-12-01', '2026-12-15')] }))).toBe('Push today.');
    const planned = [plan({ offer: offer({ from: 'hurting' }) })];
    expect(todaysSession(day({ band: 'push', planned }))).toMatchObject({ offered: true, lighter: planned[0]!.offer });
    expect(theCall(day({ band: 'push', planned }))).toBe('Easier is an option.');
  });

  it('counts for a saved workout in place of the plan as well', () => {
    const sore = day({ band: 'push', situations: [hurting(DAY)], saved: [{ id: 'lower', name: 'Lower', minutes: 65 }] });
    expect(theCall({ ...sore, choices: [makeChoice(sore, { routineId: 'lower' })] })).toBe('Lighter is an option.');
  });
});

describe('a pause that starts while Today is open', () => {
  const shown = (over: Partial<TodayInput> = {}) => ({
    ...pickCard(day({ now: at('10:55'), ...over })),
    awaySince: null as string | null,
  });
  const sick = { situations: [SICK] };

  it('is on the card at once, looked at or not', () => {
    expect(shown().card).toBe('recovery');
    expect(cardToShow(shown(), day({ ...sick, now: at('10:56') })).card).toBe('paused');
    expect(cardToShow({ card: 'recovery', awaySince: at('12:55').toISOString() }, day(sick)).card).toBe('paused');
    // Set within the minute after a notification named the card.
    const openedFrom = { card: 'recovery', at: at('10:55').toISOString() };
    expect(cardToShow(shown({ openedFrom }), day({ ...sick, openedFrom, now: at('10:55') })).card).toBe('paused');
  });

  it('gives way to a card that a notification named later, and that one then stays', () => {
    const openedFrom = { card: 'recovery', at: at('10:55').toISOString() };
    const named = shown({ ...sick, openedFrom });
    expect(named.card).toBe('recovery');
    expect(cardToShow(named, day({ ...sick, openedFrom, now: at('10:58') })).card).toBe('recovery');
  });

  it('leaves the card once the person is back', () => {
    const now = at('13:00');
    expect(cardToShow(shown({ ...sick }), day({ now })).card).toBe('day');
  });
});

describe('a pinned card', () => {
  it('gives way once it is done', () => {
    const settings = { 'today.first': 'training' };
    expect(pickCard(day({ settings }))).toMatchObject({ card: 'session', reason: 'Your pick' });
    expect(card({ settings, planned: [] })).toBe('day');
  });
});

describe('the usual food', () => {
  const settings = { 'today.first': 'food' };
  it('shows until that meal is logged, and is the food of the day when nothing is usual', () => {
    expect(card({ settings, usualFood: { logged: false } })).toBe('food');
    expect(card({ settings })).toBe('day');
    expect(cardToShow({ card: 'food', awaySince: null }, day({ usualFood: { logged: true } })).card).toBe('day');
    // Logged, so the next rule: it is time to train.
    expect(card({ settings, usualFood: { logged: true }, now: at('18:00') })).toBe('session');
  });
});

describe('cards that are switched off', () => {
  const none = { 'today.card.recovery': false, 'today.card.food': false };
  it('never show, and then the plan is left', () => {
    expect(card({ settings: { 'today.card.recovery': false }, now: at('08:00') })).toBe('day');
    expect(card({ settings: none, now: at('08:00') })).toBe('session');
    expect(card({ settings: none, planned: [] })).toBe('plan');
    expect(card({ settings: { ...none, 'today.first': 'recovery' }, planned: [] })).toBe('plan');
    expect(card({ settings: none, planned: [], healthConnected: false, now: at('08:00') })).toBe('plan');
  });
});

describe('what was learned at a place', () => {
  const there = { place: GYM, opens: opens('recovery', HABIT, GYM.id) };
  const row = { placeId: GYM.id, card: 'recovery', answer: null, ignored: 0, at: at('13:00', '2026-12-15').toISOString() };

  it('is asked about once', () => {
    const ask = { placeId: GYM.id, card: 'recovery' };
    expect(pickCard(day(there))).toMatchObject({ card: 'recovery', reason: 'At the gym, around now', ask });
    expect(pickCard(day({ ...there, now: at('20:00') })).reason).toBe('At the gym');
    expect(pickCard(day({ ...there, placeCards: [row] }))).toMatchObject({ card: 'recovery', ask: null });
    // The question stays while it is looked at.
    const shown = { ...pickCard(day(there)), awaySince: null };
    expect(cardToShow(shown, day({ ...there, placeCards: [row], now: at('15:00') }))).toMatchObject({ ask });
  });

  it('is not asked when the plan and the clock say the same, or nothing says where', () => {
    expect(pickCard(day({ ...there, now: at('10:00') })).ask).toBeNull();
    expect(pickCard(day({ opens: opens('recovery', HABIT) }))).toMatchObject({
      card: 'recovery',
      reason: 'Usually around now',
      ask: null,
    });
  });

  it('stays after Yes, at that place, until it is done', () => {
    const placeCards = [
      { ...row, card: 'plan', answer: 'yes' as const, at: at('13:00', '2026-12-01').toISOString() },
      { ...row, card: 'session', answer: 'yes' as const },
    ];
    expect(pickCard(day({ place: GYM, placeCards }))).toMatchObject({
      card: 'session',
      reason: 'At the gym, your pick',
      ask: null,
    });
    expect(card({ place: GYM, placeCards, planned: [] })).toBe('day');
    expect(card({ placeCards })).toBe('day');
    expect(card({ place: GYM, placeCards, settings: { 'today.learn': false } })).toBe('day');
  });

  it('is gone after No, until the same screen was opened there 5 times more', () => {
    const no = { ...row, answer: 'no' as const, at: at('14:00', '2026-12-12').toISOString() };
    const since = (count: number) => [...there.opens, ...opens('recovery', [1, 2, 3, 1, 2].slice(0, count), GYM.id)];
    expect(card({ ...there, placeCards: [no] })).toBe('day');
    // Three of the opens in `there` are after the answer already.
    expect(card({ ...there, opens: since(1), placeCards: [no] })).toBe('day');
    expect(pickCard(day({ ...there, opens: since(2), placeCards: [no] }))).toMatchObject({ card: 'recovery', ask: null });
  });

  it('is dropped after three visits without a touch, until its screen is opened again', () => {
    const ignored = { ...row, ignored: 3 };
    expect(card({ ...there, placeCards: [ignored] })).toBe('day');
    expect(card({ ...there, placeCards: [{ ...ignored, ignored: 2 }] })).toBe('recovery');
    expect(card({ ...there, placeCards: [{ ...ignored, at: at('12:00', '2026-12-15').toISOString() }] })).toBe('recovery');
    const anywhere = { opens: opens('recovery', HABIT), placeCards: [{ ...ignored, placeId: '' }] };
    expect(card(anywhere)).toBe('day');
  });

  it('is nothing when the usual screen has no card', () => {
    expect(card({ opens: opens('water', HABIT) })).toBe('day');
  });
});

describe('two sessions in a day', () => {
  const both = day({ planned: [plan(), SOCCER], now: at('17:00') });
  const skip = makeChoice(both, { skipped: true });

  it('a skip of one leaves the other, and its own row takes it back', () => {
    const after = { ...both, choices: [skip] };
    expect(skip.plannedId).toBe('swim');
    expect(todaysSession(after)!.session).toEqual(SOCCER);
    expect(theCall(after)).toBe('Train as planned.');
    expect(alwaysHere(after)).toMatchObject([
      { id: 'swim', title: 'Swimming', line: 'Skipped', plannedId: 'swim' },
      { id: 'soccer', line: 'Practice', plannedId: 'soccer' },
      { id: 'food', line: null, plannedId: null },
      { id: 'plan' },
    ]);
    expect(todaysSession(after, 'swim')).toMatchObject({ skipped: true, offered: false });
    const back = makeChoice(after, { skipped: false, plannedId: 'swim' });
    expect(todaysSession({ ...after, choices: [skip, back] })!.session.id).toBe('swim');
  });

  it('are a rest day only when both are skipped, and trained when one is done', () => {
    const second = makeChoice({ ...both, choices: [skip] }, { skipped: true });
    expect(theCall({ ...both, choices: [skip, second] })).toBe('Rest day.');
    expect(theCall({ ...both, planned: [plan({ status: 'done' }), SOCCER], choices: [second] })).toBe('Training done.');
  });

  it('each have a choice of their own, stored under an id of its own', () => {
    // As it is stored: one record for each id, the last one written wins.
    const stored = new Map<string, DayChoice>();
    const store = (c: DayChoice) => stored.set(choiceId(c), c);
    store(makeChoice(both, { skipped: true, plannedId: 'soccer' }));
    store(makeChoice(both, { skipped: true, plannedId: 'swim' }));
    const after = { ...both, choices: [...stored.values()] };
    expect(todaysSession(after, 'soccer')!.skipped).toBe(true);
    expect(todaysSession(after, 'swim')!.skipped).toBe(true);
    expect(theCall(after)).toBe('Rest day.');
    // A new tap on the same session takes the place of the one before.
    store(makeChoice(after, { skipped: false, plannedId: 'swim' }));
    expect(stored.size).toBe(2);
    for (const [id, body] of stored) expect([id, checkBody('day_choice', body)]).toEqual([id, { ok: true }]);
  });

  it('do not change places while somebody looks at the card', () => {
    // Halfway between 14:20 and 15:20, the other one becomes the nearest.
    const usualMin = { swim: 14 * 60 + 20, soccer: 15 * 60 + 20 };
    const before = { ...both, usualMin, now: at('14:49') };
    const after = { ...before, now: at('14:51') };
    const shown = { ...pickCard(before), awaySince: null };
    expect(shown).toMatchObject({ card: 'session', plannedId: 'swim' });
    expect(pickCard(after).plannedId).toBe('soccer');
    expect(cardToShow(shown, after)).toMatchObject({ card: 'session', plannedId: 'swim' });
    // Also under another card, for the words beside the score.
    expect(cardToShow({ ...shown, card: 'day' }, after)).toMatchObject({ card: 'day', plannedId: 'swim' });
    // Once it is skipped, or after the app was away, the other one has its turn.
    const choices = [makeChoice(after, { skipped: true, plannedId: 'swim' })];
    expect(cardToShow(shown, { ...after, choices })).toMatchObject({ card: 'session', plannedId: 'soccer' });
    expect(cardToShow({ ...shown, card: 'day' }, { ...after, choices }).plannedId).toBe('soccer');
    expect(cardToShow({ ...shown, awaySince: at('14:40').toISOString() }, after).plannedId).toBe('soccer');
  });

  it('do not change places in the minute after a notification named the card either', () => {
    const usualMin = { swim: 14 * 60 + 20, soccer: 15 * 60 + 20 };
    const openedFrom = { card: 'session', at: at('14:50').toISOString() };
    const before = { ...both, usualMin, openedFrom, now: at('14:50') };
    const after = { ...before, now: at('14:51') };
    const shown = { ...pickCard(before), awaySince: null };
    expect(pickCard(after)).toMatchObject({ card: 'session', plannedId: 'soccer' });
    expect(cardToShow(shown, after).plannedId).toBe('swim');
  });

  it('have the words of the one that is on the screen', () => {
    const run = plan({ id: 'run', sportId: 'run', title: 'Run' });
    const usualMin = { run: 14 * 60 + 20, soccer: 15 * 60 + 20 };
    const after = day({ planned: [run, SOCCER], usualMin, now: at('14:51') });
    expect(theCall(after)).toBe('Train as planned.');
    expect(theCall(after, 'run')).toBe('Run as planned.');
  });
});

describe('a saved workout in place of the plan', () => {
  const saved = [{ id: 'lower', name: 'Lower', minutes: 65 }];
  const low = day({ band: 'recover', saved });
  const picked = makeChoice(low, { routineId: 'lower' });

  it('has its own name, minutes and lighter version', () => {
    const now = { ...low, choices: [picked] };
    expect(todaysSession(now)).toMatchObject({
      session: plan(),
      routineId: 'lower',
      lighter: { title: 'Lighter Lower', minutes: 50 },
    });
    expect(theCall(now)).toBe('Lighter is an option.');
    const lighter = makeChoice(now, { pick: 'lighter' });
    expect(lighter).toMatchObject({ pick: 'lighter', routineId: 'lower' });
    expect(alwaysHere({ ...now, choices: [lighter] })[0]!.line).toBe('Lower, lighter');
  });

  it('is there again after a skip was taken back, and ends a skip when it is picked', () => {
    const skipped = makeChoice({ ...low, choices: [picked] }, { skipped: true });
    expect(makeChoice({ ...low, choices: [skipped] }, { skipped: false })).toEqual(picked);
    expect(makeChoice({ ...low, choices: [skipped] }, { pick: 'mobility' }).skipped).toBe(false);
  });

  it('gives way to the plan again, also when it was deleted', () => {
    expect(makeChoice({ ...low, choices: [picked] }, { routineId: null })).toMatchObject({ pick: 'full', routineId: null });
    expect(todaysSession({ ...low, saved: [], choices: [picked] })).toMatchObject({
      routineId: null,
      lighter: { title: 'Easier Swim' },
    });
  });
});

describe('a saved workout on a day with nothing planned', () => {
  const saved = [{ id: 'lower', name: 'Lower', minutes: 65 }];
  const free = day({ planned: [], saved, now: at('18:00') });
  const picked = makeChoice(free, { routineId: 'lower' });
  const now = { ...free, choices: [picked] };
  const after = (choice: DayChoice, over: Partial<TodayInput> = {}) => ({ ...now, choices: [choice], ...over });

  it('is the session of today', () => {
    expect(picked).toMatchObject({ day: DAY, sportId: 'swim', plannedId: null, routineId: 'lower' });
    expect(todaysSession(free)).toBeNull();
    expect(todaysSession(now)).toMatchObject({
      session: { title: 'Lower', minutes: 65, routineId: 'lower', status: 'planned' },
      selected: 'full',
      routineId: 'lower',
      skipped: false,
      offered: false,
      lighter: { title: 'Lighter Lower', minutes: 50 },
    });
    expect(theCall(now)).toBe('Train as planned.');
    expect(pickCard(now).card).toBe('session');
    expect(alwaysHere(now)[0]).toMatchObject({ id: 'swim', line: 'Lower' });
  });

  it('stands on the row of lifting for somebody who lifts', () => {
    const lifts = { ...free, sports: [sport('swim', 'Swimming'), sport('lift', 'Lifting')] };
    const rows = alwaysHere({ ...lifts, choices: [makeChoice(lifts, { routineId: 'lower' })] });
    expect(rows.map((r) => r.line)).toEqual([null, 'Lower', null, null]);
  });

  it('can be made lighter, skipped, brought back and let go, from its row too', () => {
    const id = alwaysHere(now)[0]!.plannedId!;
    const lighter = makeChoice(now, { pick: 'lighter', plannedId: id });
    expect(lighter).toMatchObject({ plannedId: null, routineId: 'lower', pick: 'lighter' });
    expect(theCall(after(lighter))).toBe('Lighter today.');
    const skipped = makeChoice(after(lighter), { skipped: true });
    expect(checkBody('day_choice', skipped)).toEqual({ ok: true });
    expect(alwaysHere(after(skipped))[0]!.line).toBe('Skipped');
    expect(pickCard(after(skipped)).card).toBe('day');
    expect(theCall(after(skipped))).toBe('');
    expect(makeChoice(after(skipped), { skipped: false, plannedId: id })).toEqual(lighter);
    expect(todaysSession(after(makeChoice(now, { routineId: null })))).toBeNull();
    expect([picked, lighter, skipped].map(choiceId)).toEqual([DAY, DAY, DAY]);
  });

  it('is done once it was finished, and gone when it was deleted or the day is over', () => {
    const finished = [{ program: { programId: null, routineId: 'lower', dayIndex: null, week: null, deload: false } }];
    const done = after(picked, { finished });
    expect(alwaysHere(done)[0]!.line).toBe('Lower, done');
    expect(theCall(done)).toBe('Training done.');
    expect(pickCard(done).card).toBe('day');
    expect(todaysSession(after(picked, { saved: [] }))).toBeNull();
    expect(todaysSession(after(picked, { now: at('18:00', '2026-12-17') }))).toBeNull();
  });
});

describe('the lighter version', () => {
  it('leaves the hard part out of the style and the name', () => {
    const run = { sportId: 'run', minutes: 45, effort: 'hard' } as const;
    expect(lighterVersion(plan({ ...run, title: 'Intervals', style: 'intervals' }), 'x')).toMatchObject({
      title: 'Easier session',
      style: null,
      minutes: 25,
      effort: 'easy',
    });
    expect(lighterVersion(plan({ ...run, title: 'Hill run', style: 'hills' }), 'x')).toMatchObject({ style: null });
    expect(lighterVersion(plan(), 'x')).toMatchObject({ title: 'Easier Swim', style: 'drills' });
  });

  it('takes nothing from the plan that is longer, farther or harder than the session', () => {
    const lighter = (over: Partial<Offer>, session: Partial<Planned> = {}) =>
      lighterVersion(plan({ minutes: 90, distanceKm: 4, ...session, offer: offer({ distanceKm: 2, ...over }) }), 'x');
    expect(lighter({})).toEqual(offer({ distanceKm: 2 }));
    expect(lighter({ minutes: 150 })).toEqual(offer({ distanceKm: 2, minutes: 45 }));
    expect(lighter({ distanceKm: 9 })).toEqual(offer({ distanceKm: 2 }));
    expect(lighter({ effort: 'hard', title: 'Race', style: 'race' })).toMatchObject({
      title: 'Easier Swim',
      style: 'drills',
      effort: 'easy',
      minutes: 35,
      reason: 'A shorter one',
    });
    // With no effort given, a session counts as moderate.
    expect(lighter({ effort: 'hard' }, { effort: null }).effort).toBe('easy');
    expect(lighter({ effort: 'moderate' }, { effort: null }).effort).toBe('moderate');
    // Nothing to compare with.
    expect(lighter({ minutes: 50 }, { minutes: null }).minutes).toBe(50);
  });

  it('goes by the words and the distance of its sport', () => {
    expect(lighterVersion(plan({ title: 'Easy ride', minutes: 60, distanceKm: 20 }), 'x')).toMatchObject({
      title: 'Shorter easy ride',
      minutes: 30,
      distanceKm: 10,
      effort: 'easy',
    });
    expect(lighterVersion(plan({ minutes: null, distanceKm: 8 }), 'x')).toMatchObject({ minutes: null, distanceKm: 4 });
    expect(lighterVersion(plan({ minutes: 15 }), 'x').minutes).toBe(15);
    expect(lighterVersion(plan({ sportId: 'lift', title: 'Upper', effort: 'hard' }), 'x').effort).toBe('hard');
  });
});

describe('the words of the day', () => {
  const said = (over: Partial<TodayInput>) => theCall(day(over));

  it('follow the table and what stands above it', () => {
    expect(said({ band: 'push' })).toBe('Push today.');
    expect(said({ band: null })).toBe('Train as planned.');
    expect(said({ planned: [plan({ sportId: 'run', title: 'Run' })] })).toBe('Run as planned.');
    expect(said({ band: 'push', feel: 2 })).toBe('Easier is an option.');
    expect(said({ situations: [SICK] })).toBe('');
    expect(said({ openSession: {} as never })).toBe('Under way.');
    expect(said({ choices: [makeChoice(day(), { pick: 'mobility' })] })).toBe('Rest day.');
    expect(said({ planned: [plan({ day: '2026-12-17' })] })).toBe('Rest day.');
    // Nobody planned anything, so it is not a rest day either.
    expect(said({ planned: [] })).toBe('');
  });

  it('say on the row how the session stands', () => {
    const line = (over: Partial<TodayInput>) => alwaysHere(day({ sports: [sport('swim', 'Swimming')], ...over }))[0]!;
    expect(line({})).toEqual({ id: 'training', title: 'Training', line: 'Swim', plannedId: 'swim' });
    expect(line({ situations: [SICK] }).line).toBe('Paused');
    // Also with nothing planned, on every row that is about training and on no other.
    expect(line({ situations: [SICK], planned: [] })).toMatchObject({ line: 'Paused', plannedId: null });
    const paused = day({ situations: [SICK], planned: [] });
    expect(alwaysHere(paused).map((r) => r.line)).toEqual(['Paused', 'Paused', null, null]);
    expect(line({ planned: [plan({ status: 'done' })] }).line).toBe('Swim, done');
    expect(line({ choices: [makeChoice(day(), { pick: 'mobility' })] }).line).toBe('Mobility');
    expect(line({ choices: [makeChoice(day(), { pick: 'lighter' })] }).line).toBe('Swim, easier');
    expect(line({ planned: [] })).toMatchObject({ line: null, plannedId: null });
  });

  it('a choice on a rest day can still be stored', () => {
    expect(makeChoice(day({ planned: [], sports: [] }), { skipped: true })).toMatchObject({ day: DAY, plannedId: null });
  });
});

describe('the stage that was furthest from usual', () => {
  const night = (d: string, deepMin: number, remMin: number, asleepMin = 420): Night => ({
    day: d,
    asleepMin,
    inBedMin: asleepMin,
    start: at('23:00', addDays(d, -1)),
    end: at('06:00', d),
    deepMin,
    remMin,
    awakeMin: 0,
    sourceName: 'Apple Watch',
  });
  const stage = (last: Night, usual: readonly [deep: number, rem: number] = [60, 100], count = 10) =>
    sleepCard(
      [...Array.from({ length: count }, (_, i) => night(addDays(DAY, i - count), ...usual)), last].map((sleep): DayMetrics => ({
        day: sleep.day,
        sleep,
        hrv: null,
        restingHr: null,
        restingHrCarried: false,
        steps: null,
        workouts: [],
        workoutMin: 0,
      })),
      480,
    ).stage;

  it('is named from 15% on', () => {
    expect(stage(night(DAY, 38, 100))).toBe('Deep 38m, 22m less than usual');
    expect(stage(night(DAY, 60, 150))).toBe('REM 2h 30m, 50m more than usual');
    expect(stage(night(DAY, 55, 95))).toBeNull();
  });

  it('is not named without stages or in the first nights', () => {
    expect(stage(night(DAY, 0, 0))).toBeNull();
    expect(stage(night(DAY, 38, 100), [0, 0])).toBeNull();
    expect(stage(night(DAY, 38, 100), [60, 100], 6)).toBeNull();
  });
});
