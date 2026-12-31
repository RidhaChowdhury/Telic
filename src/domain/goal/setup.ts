import { addDays, dayKey, startOfDay } from '../dates';
import { macroTargets, type FoodNumbers } from '../food';
import { fromKg, toKg, type Intensity, type Profile, type WeightUnit } from '../log';
import { bodyOn, proteinTarget, safeKcal } from '../nutrition';
import { KCAL_PER_KG, limitGoal, type SafetyGoal, type SafetyPerson, type SafetyReason } from '../safety';
import type { DayKey } from '../types';
import { cutPace, foodGap, PACE_STEP, type Pace } from './pace';
import { cutPath, type Lighter } from './path';

/**
 * Goal setup as rules: what is asked, what each step starts with, how far a ruler goes, and what is stored. No limit is
 * decided here. Every weight, pace and calorie goes through ../safety, and food through `safeKcal`, the one rounding.
 */

export type Direction = 'cut' | 'recomp' | 'maintain' | 'maingain' | 'bulk';
export const DIRECTIONS: readonly Direction[] = ['cut', 'recomp', 'maintain', 'maingain', 'bulk'];
/** What a direction is called in a stored goal and by the safety rules. */
export const STORED: Readonly<Record<Direction, SafetyGoal['direction']>> = {
  cut: 'lose',
  recomp: 'recomp',
  maintain: 'maintain',
  maingain: 'maingain',
  bulk: 'gain',
};
export type Watch = 'strength' | 'waist' | 'weight' | 'photo';
export const WATCHES: readonly Watch[] = ['strength', 'waist', 'weight', 'photo'];
export type Step = 'direction' | 'weigh' | 'land' | 'room' | 'watch' | 'pace' | 'gap' | 'train' | 'voice' | 'readback';
/** A part of a goal that can be changed by itself later. */
export type Part = 'direction' | 'target' | 'pace' | 'watch' | 'week' | 'coach';

export interface Range {
  readonly low: number;
  readonly high: number;
}

/** How the week is set: not at all, by Telic from a number of days, or by the person, weekday by weekday. */
export interface WeekDraft {
  readonly way: 'none' | 'suggest' | 'own';
  /** Sport ids, for a suggested week. */
  readonly sports: readonly string[];
  readonly liftDays: number;
  /** Monday first: the name of the lifting session on that day, or null for rest. */
  readonly own: readonly (string | null)[];
}

/** Everything goal setup has been told so far. Weights are in kilograms. */
export interface Draft {
  readonly direction: Direction | null;
  /** Typed in goal setup, because none was known. Stored with the goal. */
  readonly weightKg: number | null;
  /** Would rather not give a weight. */
  readonly noWeight: boolean;
  /** Where a cut or a bulk lands. */
  readonly land: Range | null;
  /** How far either side of today's weight still counts as holding it. */
  readonly roomKg: number | null;
  /** Percent of body weight a week. */
  readonly pace: Range | null;
  /** Percent of what is burned, under for a recomp and over for a maingain. */
  readonly gap: Range | null;
  readonly holds: boolean;
  readonly watch: readonly Watch[];
  readonly week: WeekDraft;
  readonly voice: Intensity;
}

export const NO_WEEK: WeekDraft = { way: 'none', sports: [], liftDays: 3, own: [null, null, null, null, null, null, null] };
export const newDraft = (voice: Intensity): Draft => ({
  direction: null,
  weightKg: null,
  noWeight: false,
  land: null,
  roomKg: null,
  pace: null,
  gap: null,
  holds: true,
  watch: [],
  week: NO_WEEK,
  voice,
});

/** What is known of the person, as the limits want it. */
export interface Facts {
  readonly unit: WeightUnit;
  readonly person: SafetyPerson;
  /** The same person at another weight, for the way down. */
  readonly lighter: Lighter | null;
  /** Why there are no calories, weights and dates, or null when there are. */
  readonly without: 'under_18' | 'no_loss' | 'weight' | 'details' | null;
}

/** Nobody is older, and nobody is born after this year. A year such as 90 is a slip of the finger, not an age. */
const OLDEST = 120;
export const birthYearKnown = (year: number | null, now: Date): year is number =>
  year !== null && Number.isInteger(year) && year >= now.getFullYear() - OLDEST && year <= now.getFullYear();

/** `typedKg` is a weight given in goal setup while the profile has none. */
export function factsOf(profile: Profile, now: Date, typedKg: number | null = null): Facts {
  const known: Profile = {
    ...profile,
    birthYear: birthYearKnown(profile.birthYear, now) ? profile.birthYear : null,
    weightKg: profile.weightKg ?? typedKg,
  };
  const body = bodyOn(known, 0, now);
  const person: SafetyPerson = body ?? {
    sex: known.sex,
    // Only the year of birth is known, so the birthday may still be ahead.
    ageYears: known.birthYear === null ? null : now.getFullYear() - known.birthYear - 1,
    heightCm: known.heightCm,
    weightKg: known.weightKg,
    restingKcal: null,
    burnKcal: null,
    noLossTargets: known.noLossTargets,
  };
  // Holding weight with no number to reach is refused to nobody but somebody under 18.
  const minor = limitGoal(person, { direction: 'maintain', landKg: null, pacePct: null }).goal === null;
  const without = minor
    ? 'under_18'
    : person.noLossTargets
      ? 'no_loss'
      : person.weightKg === null
        ? 'weight'
        : body === null
          ? 'details'
          : null;
  return { unit: profile.weightUnit, person, lighter: body ? (kg) => bodyOn({ ...known, weightKg: kg }, 0, now) : null, without };
}

/** Why this person cannot choose a direction, or null. */
export function refused(facts: Facts, direction: Direction): SafetyReason | null {
  const stored = STORED[direction];
  const plain = limitGoal(facts.person, { direction: stored, landKg: null, pacePct: null });
  if (plain.goal === null) return plain.why;
  if (direction !== 'cut' || facts.without) return null;
  // A cut needs room for the slowest pace on the ruler.
  const slowest = limitGoal(facts.person, { direction: stored, landKg: null, pacePct: PACE_STEP });
  return slowest.goal === null ? slowest.why : null;
}

// ----- the rulers -----

/** One step of a weight on a ruler, the width of a landing range and the room to hold in, in the person's unit. */
const WEIGHT_STEP: Readonly<Record<WeightUnit, number>> = { lb: 1, kg: 0.5 };
const LAND_WIDTH: Readonly<Record<WeightUnit, number>> = { lb: 4, kg: 2 };
const ROOM: Readonly<Record<WeightUnit, { least: number; usual: number; most: number }>> = {
  lb: { least: 1, usual: 3, most: 10 },
  kg: { least: 0.5, usual: 1.5, most: 5 },
};
/** A new cut lands this part lighter, a new bulk this part heavier, and no bulk is planned further than `FURTHEST_BULK`. */
const USUAL_CHANGE = 0.05;
const FURTHEST_BULK = 1.2;
/** Gaining, in percent of body weight a week. */
const BULK_PACE: Pace = { low: 0.2, high: 0.3 };
const FASTEST_BULK = 0.5;
/** A food gap, in percent of what is burned: its width, where it starts, and one step of its ruler. */
const GAP_WIDTH = 2;
const USUAL_GAP: Readonly<Record<'recomp' | 'maingain', number>> = { recomp: 6, maingain: 5 };
const GAP_STEP = 1;

const SAME = 1e-6;
const middle = (r: Range) => (r.low + r.high) / 2;
const onGrid = (n: number, step: number, round: (n: number) => number = Math.round) =>
  round(n / step + (round === Math.floor ? SAME : round === Math.ceil ? -SAME : 0)) * step;
const tidy = (n: number) => Math.round(n * 1000) / 1000;

/** The lightest and the heaviest a landing weight may be, on the ruler's grid, in the person's unit. Null: there is none. */
function landBounds(facts: Facts, direction: 'cut' | 'bulk'): Range | null {
  const { person, unit } = facts;
  const step = WEIGHT_STEP[unit];
  if (facts.without || person.weightKg === null) return null;
  const today = fromKg(person.weightKg, unit);
  if (direction === 'bulk') {
    const low = onGrid(today, step, Math.floor) + step;
    const high = onGrid(today * FURTHEST_BULK, step, Math.floor);
    return low <= high ? { low, high } : null;
  }
  // The lightest landing the rules allow is asked for with one that is far too light.
  const { goal } = limitGoal(person, { direction: 'lose', landKg: 0, pacePct: null });
  if (!goal || goal.landKg === null) return null;
  const low = onGrid(fromKg(goal.landKg, unit), step, Math.ceil);
  const below = onGrid(today, step, Math.ceil) - step;
  return low <= below ? { low, high: below } : null;
}

/** The fastest pace on the ruler. */
function fastest(facts: Facts, direction: 'cut' | 'bulk'): number {
  if (direction === 'bulk') return FASTEST_BULK;
  return limitGoal(facts.person, { direction: 'lose', landKg: null, pacePct: 100 }).goal?.pacePct ?? 0;
}
const mostGap = (facts: Facts, direction: 'recomp' | 'maingain') => foodGap(facts.person, direction, 100)?.pct ?? 0;

/** A range of this width that ends at `high`, pushed inside the bounds. */
const bandEndingAt = (high: number, width: number, bounds: Range): Range => {
  const top = Math.min(bounds.high, Math.max(bounds.low, high));
  return { low: tidy(Math.max(bounds.low, top - width)), high: tidy(top) };
};

/**
 * The draft with every value its direction needs: the usual one where nothing was chosen, and the nearest allowed one
 * where the person or the limits have changed since. Values of another direction are dropped.
 */
export function fitted(draft: Draft, facts: Facts): Draft {
  const { direction } = draft;
  const { unit, person } = facts;
  const numbers = facts.without === null && person.weightKg !== null;
  let { land, roomKg, pace, gap, watch } = draft;
  const lands = direction === 'cut' || direction === 'bulk';
  const gaps = direction === 'recomp' || direction === 'maingain';

  if (lands && numbers) {
    const bounds = landBounds(facts, direction);
    if (!bounds) land = null;
    else {
      const usual = fromKg(person.weightKg!, unit) * (direction === 'cut' ? 1 - USUAL_CHANGE : 1 + USUAL_CHANGE);
      const width = land ? fromKg(land.high - land.low, unit) : LAND_WIDTH[unit];
      const high = land ? fromKg(land.high, unit) : onGrid(usual, WEIGHT_STEP[unit]) + width / 2;
      const band = bandEndingAt(onGrid(high, WEIGHT_STEP[unit]), onGrid(width, WEIGHT_STEP[unit]), bounds);
      land = { low: toKg(band.low, unit), high: toKg(band.high, unit) };
    }
    const most = fastest(facts, direction);
    const usual = direction === 'cut' ? cutPace(person) : BULK_PACE;
    const from = pace ?? usual;
    pace = from && most >= PACE_STEP ? bandEndingAt(from.high, from.high - from.low, { low: PACE_STEP, high: most }) : null;
  } else {
    land = null;
    pace = null;
  }

  if (direction === 'maintain' && numbers) {
    const { least, usual, most } = ROOM[unit];
    const room = roomKg === null ? usual : onGrid(fromKg(roomKg, unit), WEIGHT_STEP[unit]);
    roomKg = toKg(Math.min(most, Math.max(least, room)), unit);
  } else roomKg = null;

  if (gaps && numbers) {
    const most = mostGap(facts, direction);
    gap = bandEndingAt(gap ? gap.high : USUAL_GAP[direction], gap ? gap.high - gap.low : GAP_WIDTH, { low: 0, high: most });
  } else gap = null;

  if (!gaps) watch = lands ? ['weight'] : [];
  else if (watch.length === 0 || watch.every((w) => w === 'weight')) watch = ['strength', 'waist'];

  return { ...draft, land, roomKg, pace, gap, watch };
}

/** Another direction starts from its own usual values. The same one keeps what was set. */
export function withDirection(draft: Draft, direction: Direction | null, facts: Facts): Draft {
  if (direction === draft.direction) return draft;
  const cleared = { ...draft, direction, land: null, roomKg: null, pace: null, gap: null, watch: [] };
  return direction === null ? cleared : fitted(cleared, facts);
}

/** A weight typed in goal setup, or the wish to give none. */
export const withWeight = (draft: Draft, weightKg: number | null, facts: (typedKg: number | null) => Facts): Draft =>
  fitted({ ...draft, weightKg, noWeight: weightKg === null }, facts(weightKg));

/** One of the things to go by is always left. */
export function withWatch(draft: Draft, watch: Watch): Draft {
  const has = draft.watch.includes(watch);
  if (has && draft.watch.length === 1) return draft;
  return {
    ...draft,
    watch: has ? draft.watch.filter((w) => w !== watch) : WATCHES.filter((w) => w === watch || draft.watch.includes(w)),
  };
}

const num = (n: number, decimals = 2) => String(Number(n.toFixed(decimals)));
const weight = (kg: number, unit: WeightUnit) => `${num(fromKg(kg, unit), 1)} ${unit}`;
const pct = (n: number) => `${num(n)}%`;

export interface Ruler {
  /** The ends of the line and of the range on it. */
  readonly min: number;
  readonly max: number;
  readonly low: number;
  readonly high: number;
  /** Both ends in words, as they are shown and read out. */
  readonly lowText: string;
  readonly highText: string;
  /** What the two keys do, for their labels. */
  readonly less: string;
  readonly more: string;
  readonly canLess: boolean;
  readonly canMore: boolean;
}

type RulerStep = 'land' | 'room' | 'pace' | 'gap';

/** The ruler of a step as it stands, or null when the step has none for this person. */
export function rulerOf(step: RulerStep, draft: Draft, facts: Facts): Ruler | null {
  const { unit, person } = facts;
  const { direction } = draft;
  const at = (
    min: number,
    max: number,
    low: number,
    high: number,
    say: (n: number) => string,
    less: string,
    more: string,
  ): Ruler => ({
    min,
    max,
    low,
    high,
    lowText: say(low),
    highText: say(high),
    less,
    more,
    canLess: moved(step, draft, facts, -1) !== draft,
    canMore: moved(step, draft, facts, 1) !== draft,
  });
  if (step === 'land' && draft.land && (direction === 'cut' || direction === 'bulk')) {
    const bounds = landBounds(facts, direction);
    if (!bounds) return null;
    const [low, high] = [fromKg(draft.land.low, unit), fromKg(draft.land.high, unit)].map((n) =>
      onGrid(n, WEIGHT_STEP[unit]),
    ) as [number, number];
    return at(bounds.low, bounds.high, low, high, (n) => `${num(n, 1)} ${unit}`, 'Lighter', 'Heavier');
  }
  if (step === 'room' && draft.roomKg !== null && person.weightKg !== null) {
    const band = holdBand(draft, facts);
    if (!band) return null;
    const most = toKg(ROOM[unit].most, unit);
    return at(
      fromKg(person.weightKg - most, unit),
      fromKg(person.weightKg + most, unit),
      fromKg(band.low, unit),
      fromKg(band.high, unit),
      (n) => `${num(n, 1)} ${unit}`,
      'Less room',
      'More room',
    );
  }
  if (step === 'pace' && draft.pace && (direction === 'cut' || direction === 'bulk'))
    return at(0, fastest(facts, direction), draft.pace.low, draft.pace.high, pct, 'Slower', 'Faster');
  if (step === 'gap' && draft.gap && (direction === 'recomp' || direction === 'maingain'))
    return at(0, mostGap(facts, direction), draft.gap.low, draft.gap.high, pct, 'Smaller gap', 'Bigger gap');
  return null;
}

/** The draft after one press of a ruler's key, or one step of a drag. The same draft when the ruler is at its end. */
export function moved(step: RulerStep, draft: Draft, facts: Facts, by: -1 | 1): Draft {
  const { unit } = facts;
  const { direction } = draft;
  const same = (a: Range, b: Range) => Math.abs(a.low - b.low) < SAME && Math.abs(a.high - b.high) < SAME;
  if (step === 'land' && draft.land && (direction === 'cut' || direction === 'bulk')) {
    const bounds = landBounds(facts, direction);
    if (!bounds) return draft;
    const s = WEIGHT_STEP[unit];
    const now = { low: onGrid(fromKg(draft.land.low, unit), s), high: onGrid(fromKg(draft.land.high, unit), s) };
    const next = bandEndingAt(now.high + by * s, now.high - now.low, bounds);
    // At the light end the range does not get narrower: it stops.
    if (same(now, next) || next.high - next.low < now.high - now.low - SAME) return draft;
    return { ...draft, land: { low: toKg(next.low, unit), high: toKg(next.high, unit) } };
  }
  if (step === 'room' && draft.roomKg !== null) {
    const { least, most } = ROOM[unit];
    const now = onGrid(fromKg(draft.roomKg, unit), WEIGHT_STEP[unit]);
    const next = Math.min(most, Math.max(least, now + by * WEIGHT_STEP[unit]));
    return next === now ? draft : { ...draft, roomKg: toKg(next, unit) };
  }
  if (step === 'pace' && draft.pace && (direction === 'cut' || direction === 'bulk')) {
    const width = draft.pace.high - draft.pace.low;
    const high = draft.pace.high + by * PACE_STEP;
    if (high - width < PACE_STEP - SAME || high > fastest(facts, direction) + SAME) return draft;
    return { ...draft, pace: { low: tidy(high - width), high: tidy(high) } };
  }
  if (step === 'gap' && draft.gap && (direction === 'recomp' || direction === 'maingain')) {
    const most = mostGap(facts, direction);
    const high = Math.min(most, Math.max(Math.min(most, GAP_STEP), draft.gap.high + by * GAP_STEP));
    const next = bandEndingAt(high, GAP_WIDTH, { low: 0, high: most });
    return same(next, draft.gap) ? draft : { ...draft, gap: next };
  }
  return draft;
}

/** The weights that count as holding steady, or null when there is no weight target. */
export function holdBand(draft: Draft, facts: Facts): Range | null {
  const { person } = facts;
  if (draft.direction !== 'maintain' || draft.roomKg === null || facts.without || person.weightKg === null) return null;
  const centre = limitGoal(person, { direction: 'maintain', landKg: person.weightKg, pacePct: null }).goal?.landKg ?? null;
  if (centre === null) return null;
  // The light end is a weight under today's, so the rules for losing decide how low it may be.
  const low = limitGoal(person, { direction: 'maintain', landKg: centre - draft.roomKg, pacePct: null }).goal?.landKg ?? centre;
  return { low: Math.min(low, centre), high: centre + draft.roomKg };
}

// ----- the steps -----

/** The steps this draft is asked, in order. */
export function stepsOf(draft: Draft, facts: Facts, typed: boolean = draft.weightKg !== null || draft.noWeight): Step[] {
  const { direction } = draft;
  const steps: Step[] = ['direction'];
  // Asked while the profile has no weight, and still there to go back to after an answer.
  if (facts.without === 'weight' || typed) steps.push('weigh');
  const numbers = facts.without === null;
  if (direction === 'cut' || direction === 'bulk') {
    if (numbers && draft.land) steps.push('land');
    // Without numbers the step says why there is no pace, and that the rest still works.
    if ((numbers && draft.pace) || facts.without === 'weight' || facts.without === 'details') steps.push('pace');
  }
  if (direction === 'maintain' && numbers && draft.roomKg !== null) steps.push('room');
  if (direction === 'recomp' || direction === 'maingain') {
    steps.push('watch');
    if (numbers && draft.gap) steps.push('gap');
  }
  return [...steps, 'train', 'voice', 'readback'];
}

/** The steps asked again when one part of a set goal is changed: that part, and what depends on it. */
export function stepsToChange(part: Part, draft: Draft, facts: Facts): Step[] {
  const all = stepsOf(draft, facts);
  const only = (...wanted: Step[]) => all.filter((s) => wanted.includes(s));
  switch (part) {
    case 'direction':
      return only('direction', 'weigh', 'land', 'room', 'watch', 'pace', 'gap');
    case 'target':
      return only('land', 'room');
    case 'pace':
      return only('pace', 'gap');
    case 'watch':
      return only('watch');
    case 'week':
      return only('train');
    case 'coach':
      return only('voice');
  }
}

/** Whether Continue may be pressed on a step. */
export function answered(step: Step, draft: Draft, facts: Facts): boolean {
  if (step === 'direction') return draft.direction !== null && refused(facts, draft.direction) === null;
  if (step === 'weigh') return draft.weightKg !== null || draft.noWeight;
  return true;
}

// ----- what it comes to -----

export interface Outlook {
  /** What to eat in a day, as every screen shows it. Null when there is no calorie target. */
  readonly food: FoodNumbers | null;
  /** The line of the plan, in weeks from today. Null when the goal has no weight to reach or no date. */
  readonly line: readonly { readonly week: number; readonly weightKg: number }[] | null;
  readonly earlyWeeks: number | null;
  readonly lateWeeks: number | null;
  /** The weeks in which a cut rests. */
  readonly holds: readonly { readonly from: number; readonly to: number }[];
  /** A cut that is allowed and still never lands, because the least food is reached on the way. */
  readonly neverLands: boolean;
}

const NOTHING: Outlook = { food: null, line: null, earlyWeeks: null, lateWeeks: null, holds: [], neverLands: false };

/** Food and dates for a draft. Nothing for somebody who may have no targets, or whose numbers are not known. */
export function outlookOf(draft: Draft, facts: Facts): Outlook {
  const { person } = facts;
  const { direction } = draft;
  const { weightKg, burnKcal } = person;
  if (direction === null || facts.without || weightKg === null || burnKcal === null) return NOTHING;
  if (refused(facts, direction)) return NOTHING;

  const aDay = (pacePct: number) => (pacePct / 100) * weightKg * (KCAL_PER_KG / 7);
  let eat: number | null = burnKcal;
  let rest: Partial<Outlook> = {};
  if (direction === 'cut' && draft.land && draft.pace) {
    eat = burnKcal - aDay(middle(draft.pace));
    const plan = { landKg: middle(draft.land), pace: draft.pace, holds: draft.holds };
    const path = facts.lighter ? cutPath(person, plan, facts.lighter) : null;
    rest = path
      ? { line: path.line, earlyWeeks: path.earlyWeeks, lateWeeks: path.lateWeeks, holds: path.holds }
      : { neverLands: cutPath(person, plan) !== null };
  } else if (direction === 'bulk' && draft.land && draft.pace) {
    eat = burnKcal + aDay(middle(draft.pace));
    const landKg = middle(draft.land);
    const weeksAt = (p: number) => Math.log(landKg / weightKg) / Math.log(1 + p / 100);
    const weeks = weeksAt(middle(draft.pace));
    const line = Array.from({ length: Math.ceil(weeks - SAME) }, (_, week) => ({
      week,
      weightKg: weightKg * (1 + middle(draft.pace!) / 100) ** week,
    }));
    rest = {
      line: [...line, { week: weeks, weightKg: landKg }],
      earlyWeeks: weeksAt(draft.pace.high),
      lateWeeks: weeksAt(draft.pace.low),
    };
  } else if ((direction === 'recomp' || direction === 'maingain') && draft.gap) {
    eat = foodGap(person, direction, middle(draft.gap))?.eatKcal ?? null;
  } else if (direction !== 'maintain') eat = null;

  const safe = eat === null ? null : safeKcal(person, eat);
  return { ...NOTHING, ...rest, food: safe ? macroTargets(safe.kcal, proteinTarget(weightKg)) : null };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "early March", with the year when it is not this one. A week is not promised to the day. */
export function roughly(weeks: number, now: Date): string {
  const then = startOfDay(addDays(dayKey(now), Math.round(weeks * 7)));
  const part = then.getDate() <= 10 ? 'early' : then.getDate() <= 20 ? 'mid' : 'late';
  const year = then.getFullYear() === now.getFullYear() ? '' : ` ${then.getFullYear()}`;
  return `${part} ${MONTHS[then.getMonth()]}${year}`;
}

/** When the goal lands, as one sentence, or null when it has no date. */
export function landingWords(outlook: Outlook, now: Date): string | null {
  if (outlook.earlyWeeks === null || outlook.lateWeeks === null) return null;
  const [early, late] = [roughly(outlook.earlyWeeks, now), roughly(outlook.lateWeeks, now)];
  return early === late ? `You would land around ${early}.` : `You would land between ${early} and ${late}.`;
}

export const foodWords = (food: FoodNumbers) =>
  `About ${food.kcal.toLocaleString('en-US')} kcal and ${food.proteinG} g protein a day.`;

// ----- the week -----

/** Lifting days Telic spreads over a week, Monday first, so that hard days have a day between them where that fits. */
const SPREAD: Readonly<Record<number, readonly number[]>> = {
  0: [],
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};
export const MOST_LIFT_DAYS = 6;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const shortDay = (i: number) => WEEKDAYS[i]!.slice(0, 3);

/** The sports a suggested week can be told about. Lifting has its days here, the others are fitted by Build a plan. */
export const SPORTS: readonly { readonly id: string; readonly name: string }[] = [
  { id: 'lift', name: 'Lifting' },
  { id: 'run', name: 'Running' },
  { id: 'bike', name: 'Cycling' },
  { id: 'swim', name: 'Swimming' },
  { id: 'climb', name: 'Climbing' },
  { id: 'walk', name: 'Walking' },
  { id: 'yoga', name: 'Yoga' },
];
/** The names a lifting day of one's own can have. */
export const LIFT_DAYS = ['Upper', 'Lower', 'Push', 'Pull', 'Legs', 'Full body', 'Arms', 'Lifting'] as const;

/** The weekdays with lifting on them, Monday as 0, and what each is called. */
export function liftingDays(week: WeekDraft): readonly { readonly day: number; readonly name: string | null }[] {
  if (week.way === 'own') return week.own.flatMap((name, day) => (name === null ? [] : [{ day, name }]));
  if (week.way !== 'suggest' || !week.sports.includes('lift')) return [];
  return (SPREAD[Math.min(MOST_LIFT_DAYS, Math.max(0, week.liftDays))] ?? []).map((day) => ({ day, name: null }));
}

/** "4 lifting days: Mon, Tue, Thu, Fri", with the other sports of a suggested week after it. */
export function weekWords(week: WeekDraft): string {
  const days = liftingDays(week);
  const others =
    week.way === 'suggest'
      ? SPORTS.filter((s) => s.id !== 'lift' && week.sports.includes(s.id)).map((s) => s.name.toLowerCase())
      : [];
  const lifting =
    days.length === 0
      ? null
      : `${days.length} lifting ${days.length === 1 ? 'day' : 'days'}: ${days.map((d) => shortDay(d.day)).join(', ')}`;
  if (!lifting && others.length === 0) return 'No days set';
  return [lifting, others.length > 0 ? `${lifting ? 'plus' : 'No set days for'} ${list(others)}` : null]
    .filter(Boolean)
    .join(', ');
}

const list = (words: readonly string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;

// ----- the read-back -----

const DIRECTION_WORDS: Readonly<Record<Direction, string>> = {
  cut: 'Lose weight',
  recomp: 'Recomp',
  maintain: 'Hold steady',
  maingain: 'Maingain',
  bulk: 'Gain weight',
};
const VOICE_WORDS: Readonly<Record<Intensity, string>> = { gentle: 'Gentle', steady: 'Steady', push: 'Push' };
const WATCH_WORDS: Readonly<Record<Watch, string>> = { strength: 'strength', waist: 'waist', weight: 'weight', photo: 'photos' };

/** Why there are no numbers, said plainly and without blame. */
export const WITHOUT_WORDS: Readonly<Record<NonNullable<Facts['without']>, string>> = {
  under_18: 'Telic sets weight and calorie targets for adults only. Training, sleep and recovery still work.',
  no_loss: 'No weight target and no calorie target while you are pregnant or breastfeeding.',
  weight: 'No calories and no date without a weight. Training, sleep and recovery still work.',
  details: 'Calories and dates need your height, sex and birth year. Training, sleep and recovery still work.',
};

/** Why a direction is off, for the line under it. */
export const REFUSED_WORDS: Readonly<Record<SafetyReason, string>> = {
  under_18: 'For adults only.',
  no_loss: 'Not while pregnant or breastfeeding.',
  under_weight: 'Telic plans no loss from your weight.',
  under_floor: 'Your food is already at the least Telic suggests.',
  too_fast: 'Your food is already at the least Telic suggests.',
};

export interface ReadBack {
  readonly direction: string;
  /** Null when the goal has no weight to reach. */
  readonly target: string | null;
  readonly pace: string | null;
  readonly watch: string | null;
  readonly week: string;
  readonly coach: string;
  /** Said under the parts: why something is missing. */
  readonly note: string | null;
}

/** The goal in the words the person reads before setting it, and afterwards on "Your goal". */
export function readBack(draft: Draft, facts: Facts): ReadBack {
  const { unit } = facts;
  const { direction } = draft;
  const band = holdBand(draft, facts);
  const lands = (direction === 'cut' || direction === 'bulk') && draft.land;
  const target = lands
    ? `Between ${num(onGrid(fromKg(draft.land!.low, unit), WEIGHT_STEP[unit]), 1)} and ${weight(toKg(onGrid(fromKg(draft.land!.high, unit), WEIGHT_STEP[unit]), unit), unit)}`
    : band && draft.roomKg !== null && facts.person.weightKg !== null
      ? `Within ${weight(draft.roomKg, unit)} of ${weight(facts.person.weightKg, unit)}`
      : null;
  const pace =
    lands && draft.pace
      ? `${num(draft.pace.low)} to ${pct(draft.pace.high)} of body weight a week`
      : draft.gap && (direction === 'recomp' || direction === 'maingain')
        ? `${num(draft.gap.low)} to ${pct(draft.gap.high)} ${direction === 'recomp' ? 'under' : 'over'} what you burn`
        : null;
  const watch =
    direction === 'recomp' || direction === 'maingain' ? `Going by ${list(draft.watch.map((w) => WATCH_WORDS[w]))}` : null;
  const note = facts.without ? WITHOUT_WORDS[facts.without] : direction === 'maintain' && !band ? 'No weight target.' : null;
  return {
    direction: direction ? DIRECTION_WORDS[direction] : '',
    target,
    pace,
    watch,
    week: weekWords(draft.week),
    coach: VOICE_WORDS[draft.voice],
    note,
  };
}

// ----- what is stored -----

/** A goal as it is stored: the fields of GoalRecord in src/contracts that goal setup fills. */
export interface StoredGoal {
  readonly direction: SafetyGoal['direction'] | 'dirty';
  readonly startedOn: DayKey;
  readonly endedOn: DayKey | null;
  readonly startWeightKg: number | null;
  readonly landKg: Range | null;
  readonly pace: Range | null;
  readonly watch: readonly Watch[];
  readonly holds: boolean;
}

const kg = (n: number) => Math.round(n * 100) / 100;

/**
 * The goal to store, after the safety rules have had the last word on every number in it. Null when this person may
 * not have this goal at all. Somebody without numbers gets the direction alone.
 */
export function goalToStore(draft: Draft, facts: Facts, today: DayKey): StoredGoal | null {
  const { direction } = draft;
  const { person } = facts;
  if (direction === null || refused(facts, direction) !== null) return null;
  const stored = STORED[direction];
  const plain: StoredGoal = {
    direction: stored,
    startedOn: today,
    endedOn: null,
    startWeightKg: person.weightKg === null ? null : kg(person.weightKg),
    landKg: null,
    pace: null,
    watch: draft.watch,
    holds: direction === 'cut' && draft.holds,
  };
  if (facts.without) return { ...plain, startWeightKg: facts.without === 'weight' ? null : plain.startWeightKg };

  if ((direction === 'cut' || direction === 'bulk') && draft.land && draft.pace) {
    const light = limitGoal(person, { direction: stored, landKg: draft.land.low, pacePct: draft.pace.high }).goal;
    if (light === null) return null;
    if (light.landKg === null || light.pacePct === null) return plain;
    const low = kg(Math.max(draft.land.low, light.landKg));
    const fast = direction === 'bulk' ? Math.min(light.pacePct, FASTEST_BULK) : light.pacePct;
    return {
      ...plain,
      landKg: { low, high: kg(Math.max(low, draft.land.high)) },
      pace: { low: tidy(Math.min(draft.pace.low, fast)), high: tidy(fast) },
    };
  }
  if (direction === 'maintain') {
    const band = holdBand(draft, facts);
    return band ? { ...plain, landKg: { low: kg(band.low), high: kg(band.high) } } : plain;
  }
  if ((direction === 'recomp' || direction === 'maingain') && draft.gap) {
    const most = foodGap(person, direction, draft.gap.high)?.pct ?? null;
    return most === null ? plain : { ...plain, pace: { low: tidy(Math.min(draft.gap.low, most)), high: tidy(most) } };
  }
  return plain;
}

/** A stored goal as a draft, to show it and to change one part of it. */
export function draftOf(goal: StoredGoal, week: WeekDraft, voice: Intensity): Draft {
  const direction = (Object.keys(STORED) as Direction[]).find((d) => STORED[d] === goal.direction) ?? 'bulk';
  const gaps = direction === 'recomp' || direction === 'maingain';
  return {
    direction,
    weightKg: null,
    noWeight: goal.startWeightKg === null,
    land: direction === 'cut' || direction === 'bulk' ? goal.landKg : null,
    roomKg: direction === 'maintain' && goal.landKg ? (goal.landKg.high - goal.landKg.low) / 2 : null,
    pace: gaps ? null : goal.pace,
    gap: gaps ? goal.pace : null,
    holds: goal.holds,
    watch: goal.watch,
    week,
    voice,
  };
}

/** What the profile says of the goal, for the screens that still read it there. */
export function profileOf(draft: Draft, stored: StoredGoal): Pick<Profile, 'goal' | 'targetWeightKg' | 'intensity'> {
  const goal = draft.direction === 'cut' ? 'lose' : draft.direction === 'bulk' ? 'gain' : 'maintain';
  return {
    goal,
    targetWeightKg: goal !== 'maintain' && stored.landKg ? kg(middle(stored.landKg)) : null,
    intensity: draft.voice,
  };
}

/**
 * A change to the profile with the safety rules applied: a target weight no lighter than a goal may end, none for somebody
 * who may have no target, and no year of birth that cannot be one. The stepper of first run and the fields in Settings
 * both store through this.
 */
export function limitProfile(before: Profile, patch: Partial<Profile>, now: Date): Partial<Profile> {
  const safe: { -readonly [K in keyof Profile]?: Profile[K] } = { ...patch };
  if (safe.birthYear !== undefined && safe.birthYear !== null && !birthYearKnown(safe.birthYear, now)) delete safe.birthYear;
  const next = { ...before, ...safe };
  if (next.targetWeightKg === null) return safe;
  const { person } = factsOf(next, now);
  const { goal } = limitGoal(person, { direction: next.goal, landKg: next.targetWeightKg, pacePct: null });
  const target = goal?.landKg ?? null;
  if (target !== before.targetWeightKg || 'targetWeightKg' in safe) safe.targetWeightKg = target;
  return safe;
}
