import { COACH_TOOLS, type CoachToolName } from '@/contracts/coach/tools';
import type { BodyOf } from '@/contracts/records';
import { fittedPlan } from '@/domain/coach/situations';
import { DEFAULT_LIFTING, type Exercise } from '@/domain/lifting';

import { NOW } from '../data/server';

import { agreesTo, cardFor, planned, proposed, RUN, TODAY, WATER, type Change } from './coach-cards';
import { putAway, withCoach, wordsIn, type CoachPhone } from './coach-phone';
import { knows, somebody } from './coach-somebody';
import { known, LIBRARY, UPPER } from './week';

/**
 * A card brings a tool and what it was asked for, and nothing else. What that comes to is worked out on the phone, from the
 * records there. Each kind of change is tried here on one invented plan: Upper this Thursday and the next, and a run on
 * Friday. What the sessions come to is read with `fittedPlan`, as Today and the week read it.
 */
const THURSDAY = '2026-12-31';
const UPPER_1 = planned({ id: 'p-upper-1', day: THURSDAY, sportId: 'lift', title: 'Upper', routineId: UPPER.id, minutes: 52 });
const UPPER_2 = { ...UPPER_1, id: 'p-upper-2', day: '2027-01-07' };
/** The person's own exercise, so it is on this phone and nowhere else. */
const BELL_PRESS: Exercise = { ...known('db-bench-press'), id: 'x-bell-press', name: 'Bell press', custom: true };
const GOAL: BodyOf<'goal'> = {
  id: 'g-hold',
  direction: 'maintain',
  startedOn: '2026-10-05',
  endedOn: null,
  startWeightKg: 82,
  landKg: null,
  pace: null,
  watch: ['weight'],
  holds: false,
  better: [],
};
const TARGET: BodyOf<'target'> = {
  from: '2026-10-05',
  kcal: 2530,
  proteinG: 150,
  carbsG: 312,
  fatG: 76,
  adjustKcal: 0,
  basis: { sex: 'male', restingKcal: 1745 },
};

let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
  await knows(
    phone,
    somebody(),
    ['routine', UPPER.id, UPPER],
    ['exercise', BELL_PRESS.id, BELL_PRESS],
    ['planned', UPPER_1.id, UPPER_1],
    ['planned', UPPER_2.id, UPPER_2],
    ['planned', RUN.id, RUN],
    ['goal', GOAL.id, GOAL],
    ['target', 'target', TARGET],
  );
});
afterEach(putAway);

/** The sessions there will be now. */
const sessions = () =>
  fittedPlan({
    planned: phone.holds('planned'),
    routines: phone.holds('routine'),
    situations: phone.holds('situation'),
    library: [...LIBRARY, BELL_PRESS],
    settings: DEFAULT_LIFTING,
    today: TODAY,
  });
const session = (id: string) => sessions().find((s) => s.id === id);
const lifts = (id: string) => session(id)?.lifts.map((l) => l.exerciseId);
const sets = (id: string) => session(id)?.lifts.map((l) => l.sets);
const USUAL = { lifts: UPPER.exercises.map((l) => l.exerciseId), sets: [4, 4, 3, 3, 3] };

const card = (tool: CoachToolName, input: object) => cardFor('c-1', tool, input);
/** The coach proposes it, and the person agrees. */
const does = async (tool: CoachToolName, input: object) => {
  await proposed(phone, card(tool, input));
  await agreesTo(phone, card(tool, input));
};

const week = (change: object) => ({ changes: [{ muscle: null, toSets: null, toTime: null, ...change }] });
const RICE = { foodId: null, name: 'Rice', amount: 200, unit: 'g', kcal: 260, proteinG: 5, carbsG: 57, fatG: 1, sure: false };
/** One of each kind of change. */
const CARDS = [
  ['propose_move_session', { sessionId: UPPER_1.id, toDay: '2027-01-02' }],
  ['propose_swap_exercise', { sessionId: UPPER_1.id, exerciseId: 'bench-press', toExerciseId: BELL_PRESS.id, scope: 'today' }],
  ['propose_shorten_session', { sessionId: UPPER_1.id, minutes: 30 }],
  ['propose_lighter_session', { sessionId: UPPER_1.id }],
  ['propose_week_change', week({ kind: 'easier_week' })],
  ['propose_travel', { days: [THURSDAY, RUN.day], equipment: 'hotel' }],
  ['propose_pain', { area: 'shoulder' }],
  ['propose_pause', { action: 'pause' }],
  ['propose_food_target', { kcal: 2300, proteinG: 160, why: 'You asked for a bit less.' }],
  ['propose_goal', { direction: 'lose', landKg: 78, pacePct: 0.5 }],
  ['propose_food_log', { day: TODAY, meal: 'lunch', items: [RICE] }],
  ['propose_water', { ml: 500 }],
  ['propose_reminder', { text: 'Stretch', day: THURSDAY, time: '18:00' }],
] as const satisfies readonly (readonly [CoachToolName, object])[];

describe('every kind of change', () => {
  it('[COACH-010] is tried here, but for memory, which comes with its records', () => {
    const all = (Object.keys(COACH_TOOLS) as CoachToolName[]).filter((t) => COACH_TOOLS[t].effect === 'propose');
    expect([...CARDS.map(([tool]) => tool), 'memory'].sort()).toEqual(all.sort());
  });

  it.each(CARDS)(
    '[COACH-025] %s: a card that brings no records still changes something once it is agreed to',
    async (tool, input) => {
      const before = phone.plan;
      await proposed(phone, card(tool, input));
      expect(phone.plan).toEqual(before);
      await agreesTo(phone, card(tool, input));
      expect(phone.card('c-1').done).toBe(true);
      expect(phone.plan).not.toEqual(before);
    },
  );

  it.each(CARDS)('[COACH-010] %s: put back after a new start, every record is what it was', async (tool, input) => {
    const before = phone.plan;
    await does(tool, input);
    expect(phone.card('c-1').done).toBe(true);
    await phone.open();
    await phone.in((chat) => chat.open());
    await phone.in((chat) => chat.putBack('c-1'));
    expect(phone.plan).toEqual(before);
    expect(phone.card('c-1').done).toBe(false);
  });
});

describe('what each of them does', () => {
  it('[COACH-025] a session goes to another day, and no other session does', async () => {
    await does('propose_move_session', { sessionId: UPPER_1.id, toDay: '2027-01-02' });
    expect(sessions().map((s) => [s.id, s.day])).toEqual(
      expect.arrayContaining([
        [UPPER_1.id, '2027-01-02'],
        [UPPER_2.id, UPPER_2.day],
        [RUN.id, RUN.day],
      ]),
    );
  });

  const swap = (scope: 'today' | 'always') => ({
    sessionId: UPPER_1.id,
    exerciseId: 'bench-press',
    toExerciseId: BELL_PRESS.id,
    scope,
  });
  const SWAPPED = [BELL_PRESS.id, ...USUAL.lifts.slice(1)];

  it('[COACH-025] an exercise is replaced today, in its place and with its sets, and is back next week', async () => {
    await does('propose_swap_exercise', swap('today'));
    expect([lifts(UPPER_1.id), sets(UPPER_1.id)]).toEqual([SWAPPED, USUAL.sets]);
    expect(lifts(UPPER_2.id)).toEqual(USUAL.lifts);
  });

  it('[COACH-025] or from now on', async () => {
    await does('propose_swap_exercise', swap('always'));
    expect([lifts(UPPER_1.id), lifts(UPPER_2.id)]).toEqual([SWAPPED, SWAPPED]);
  });

  it('[COACH-025] a session of lifting gets shorter: fewer sets, and the big lift stays', async () => {
    await does('propose_shorten_session', { sessionId: UPPER_1.id, minutes: 30 });
    const total = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
    expect(session(UPPER_1.id)!.minutes).toBeLessThanOrEqual(30);
    expect(total(sets(UPPER_1.id)!)).toBeLessThan(total(USUAL.sets));
    expect(lifts(UPPER_1.id)).toContain('bench-press');
    expect([sets(UPPER_2.id), session(UPPER_2.id)!.minutes]).toEqual([USUAL.sets, 52]);
  });

  it('[COACH-025] a run gets shorter and stays a run on its day', async () => {
    await does('propose_shorten_session', { sessionId: RUN.id, minutes: 25 });
    expect(session(RUN.id)).toMatchObject({ day: RUN.day, title: RUN.title, minutes: 25 });
  });

  it('[COACH-025] the lighter version is picked for that session, and the plan above it stays', async () => {
    await does('propose_lighter_session', { sessionId: UPPER_1.id });
    expect(phone.holds('day_choice')).toEqual([
      expect.objectContaining({ day: THURSDAY, plannedId: UPPER_1.id, pick: 'lighter', skipped: false }),
    ]);
    expect(phone.holds('planned')).toEqual([RUN, UPPER_1, UPPER_2]);
  });

  it('[COACH-025] an easier week has one set less on each lift and a shorter run, and next week is as planned', async () => {
    await does('propose_week_change', week({ kind: 'easier_week' }));
    expect([lifts(UPPER_1.id), sets(UPPER_1.id)]).toEqual([USUAL.lifts, [3, 3, 2, 2, 2]]);
    expect(session(RUN.id)!.minutes).toBeLessThan(RUN.minutes!);
    expect(sets(UPPER_2.id)).toEqual(USUAL.sets);
  });

  it('[COACH-025] fewer sets for the chest take them from the lift for the chest, this week', async () => {
    await does('propose_week_change', week({ kind: 'sets', muscle: 'chest', toSets: 3 }));
    expect(sets(UPPER_1.id)).toEqual([3, 4, 3, 3, 3]);
  });

  it.each([
    ['22:15', 1335],
    ['00:30', 1470],
  ])('[COACH-025] the bedtime is the one that was said: %s', async (toTime, minutes) => {
    await does('propose_week_change', week({ kind: 'bedtime', toTime }));
    const setting = phone.records('setting').find((r) => r.id === 'sleep.bed.at');
    expect(setting?.body).toEqual({ value: minutes });
  });

  it('[COACH-025] away with a hotel gym, the lifts of those days need only what is there', async () => {
    await does('propose_travel', { days: [THURSDAY, RUN.day], equipment: 'hotel' });
    const there = session(UPPER_1.id)!.lifts.map((l) => l.equipment);
    expect(there.length).toBeGreaterThan(0);
    expect(there.filter((kit) => !['dumbbell', 'bodyweight'].includes(kit))).toEqual([]);
    expect(lifts(UPPER_2.id)).toEqual(USUAL.lifts);
  });

  it('[COACH-025] what loads a part that hurts is out for 7 days, and the line about a doctor stands on the card', async () => {
    const hurts = card('propose_pain', { area: 'shoulder' });
    const doctor = 'Pain that lasts or gets worse: see a doctor or physio.';
    await proposed(phone, hurts);
    expect(wordsIn(phone.last)).toContain(doctor);
    await agreesTo(phone, hurts);
    expect(lifts(UPPER_1.id)).toEqual(['weighted-pull-up', 'seated-cable-row', 'tricep-pushdown']);
    expect(lifts(UPPER_2.id)).toEqual(USUAL.lifts);
    expect(wordsIn(phone.last)).toContain(doctor);
  });

  it('[COACH-006] a pause takes every session out, and I’m back brings them back, easier at first', async () => {
    await does('propose_pause', { action: 'pause' });
    expect(sessions()).toEqual([]);
    const back = cardFor('c-2', 'propose_pause', { action: 'resume' });
    await proposed(phone, back);
    await agreesTo(phone, back);
    expect(sessions().map((s) => s.id)).toEqual(expect.arrayContaining([UPPER_1.id, UPPER_2.id, RUN.id]));
    expect(sets(UPPER_1.id)).toEqual([3, 3, 2, 2, 2]);
  });

  it('[COACH-025] a food target has the calories and the protein of the card, and macros that add up to them', async () => {
    await does('propose_food_target', { kcal: 2300, proteinG: 160, why: 'You asked for a bit less.' });
    const [target, ...more] = phone.holds('target');
    expect(more).toEqual([]);
    expect(target).toMatchObject({ kcal: 2300, proteinG: 160, basis: { sex: 'male' } });
    expect(Math.abs(4 * target!.proteinG + 4 * target!.carbsG + 9 * target!.fatG - 2300)).toBeLessThanOrEqual(10);
    // Its own floor goes along, so the server can check it too.
    expect(Math.round(target!.basis.restingKcal!)).toBe(1745);
  });

  it('[COACH-025] a new goal is the only one in force, from today and from today’s weight', async () => {
    await does('propose_goal', { direction: 'lose', landKg: 78, pacePct: 0.5 });
    const [goal, ...more] = phone.holds('goal').filter((g) => g.endedOn === null);
    expect(more).toEqual([]);
    expect(goal).toMatchObject({ direction: 'lose', startedOn: TODAY, startWeightKg: 82 });
    expect([goal!.landKg!.low <= 78, 78 <= goal!.landKg!.high]).toEqual([true, true]);
    expect([goal!.pace!.low <= 0.5, 0.5 <= goal!.pace!.high]).toEqual([true, true]);
  });

  it('[COACH-025] a food is logged on its day and to its meal, with the calories of the whole amount', async () => {
    await does('propose_food_log', { day: '2026-12-29', meal: 'dinner', items: [RICE] });
    const [food, ...more] = phone.holds('food');
    expect(more).toEqual([]);
    expect([food!.day, food!.meal, food!.item.name]).toEqual(['2026-12-29', 'dinner', 'Rice']);
    expect(food!.item.perServing.kcal! * food!.quantity).toBeCloseTo(260, 0);
  });

  it('[COACH-025] a drink is logged today', async () => {
    await does('propose_water', { ml: 330 });
    expect(phone.holds('water').map((w) => [w.day, w.ml])).toEqual([[TODAY, 330]]);
  });

  it('[COACH-025] a reminder is set for its day and time', async () => {
    await does('propose_reminder', { text: 'Stretch', day: THURSDAY, time: '18:00' });
    expect(phone.holds('reminder')).toEqual([
      expect.objectContaining({ text: 'Stretch', day: THURSDAY, time: '18:00', state: 'set' }),
    ]);
  });
});

describe('records that come with a card', () => {
  it('[COACH-011] do not count: the card does what it says', async () => {
    const body = { id: 'w-other', day: TODAY, at: NOW, ml: 5000, vessel: null };
    const brings: Change = {
      ...WATER,
      after: [{ kind: 'water', id: body.id, body }],
      before: [{ kind: 'water', id: body.id, body: null }],
    };
    await proposed(phone, brings);
    await agreesTo(phone, brings);
    expect(phone.holds('water').map((w) => w.ml)).toEqual([500]);
  });

  /** The one exception: the memories go along with the message, so the server has all it needs (S6-06). */
  const EARLY: BodyOf<'coach_memory'> = {
    id: 'mem-early',
    kind: 'fact',
    text: 'Trains at 06:00, before work',
    from: 'said',
    messageId: null,
    createdAt: NOW,
    lastUsedAt: null,
    until: null,
    status: 'live',
    replaces: null,
  };
  const memory = (op: 'remember' | 'forget', after: BodyOf<'coach_memory'> | null, before: BodyOf<'coach_memory'> | null) => ({
    ...cardFor('c-memory', 'memory', {
      op,
      kind: op === 'remember' ? 'fact' : null,
      text: op === 'remember' ? EARLY.text : null,
      expiresDays: null,
      memoryId: op === 'forget' ? EARLY.id : null,
    }),
    after: [{ kind: 'coach_memory', id: EARLY.id, body: after }],
    before: [{ kind: 'coach_memory', id: EARLY.id, body: before }],
  });
  /** Whether it waits for a yes is not decided (docs/build/BLOCKED.md). Either way it is kept in the end. */
  const settled = async (card: Change) => {
    await proposed(phone, card);
    if (!phone.card(card.id).done) await agreesTo(phone, card);
    expect(phone.card(card.id).done).toBe(true);
  };

  it('[COACH-010] but something to remember is kept as it came, and the check forgets it', async () => {
    await settled(memory('remember', EARLY, null));
    expect(phone.holds('coach_memory')).toEqual([EARLY]);
    await phone.in((chat) => chat.putBack('c-memory'));
    expect(phone.holds('coach_memory')).toEqual([]);
  });

  it('[COACH-010] and something to forget is gone', async () => {
    await knows(phone, ['coach_memory', EARLY.id, EARLY]);
    await settled(memory('forget', null, EARLY));
    expect(phone.holds('coach_memory')).toEqual([]);
  });
});
