import type { LiftExercise, LiftSet, WeightUnit } from '../log';
import { workSets } from './progression';
import type { LiftingSettings } from './types';
import { inUnit, kindOf, loads, nearestLoadable } from './weights';

/** Reps left to stop at. */
export const STOP_AT = 2;

/** 4 is the most that is asked for, and means 4 or more. */
const MOST_LEFT = 4;
/** What one rep is worth: this share of the weight comes off for each rep that was missing, up to a fifth. */
const REP_SHARE = 0.04;
const MOST_OFF = 0.2;
/** With reps to spare at the top of the range, up to this share goes on. */
const MOST_ON = 0.05;
/** After so many suggestions passed over in a row the words go, and then the ring too. */
const QUIET_AFTER = 2;
const SILENT_AFTER = 4;

/** What the two keys beside the weight are worked out from. Weights are in the person's own unit. */
export interface StepQuestion {
  readonly equipment: string;
  readonly unit: WeightUnit;
  readonly rack: Pick<LiftingSettings, 'bar' | 'plates'>;
  readonly lowerBody: boolean;
  /** What the field says now. */
  readonly weight: number;
  /** `drop` is the lighter part of a drop set. */
  readonly kind: 'work' | 'warmup' | 'drop';
  readonly repMin: number;
  readonly repMax: number;
  /** The work set done just before on this lift today. `rir` is reps left, null when effort was skipped. */
  readonly last: { readonly weight: number; readonly reps: number; readonly rir: number | null } | null;
  /** There is no earlier workout with this lift. */
  readonly firstTime: boolean;
  /** The person picked the lighter session today. */
  readonly lighter: boolean;
  /** How many suggestions on this lift were passed over in a row. */
  readonly passedOver: number;
  /** Reps left to stop at. */
  readonly target: number;
}

/** One key: how much it changes the weight, and the weight it gives. */
export interface StepKey {
  readonly by: number;
  readonly to: number;
}

export interface StepKeys {
  /** Null: there is nothing to go to. */
  readonly down: StepKey | null;
  readonly up: StepKey | null;
  /** The key with the heavier ring. Only ever a hint: the weight changes when a key is tapped. */
  readonly forward: 'down' | 'up' | null;
  /** The words above the keys. */
  readonly words: string;
}

/** What the last set says about the next one. `off` and `on` are how much lighter and heavier the keys may go. */
interface Hint {
  readonly forward: StepKeys['forward'];
  readonly words: string;
  readonly off?: number;
  readonly on?: number;
}
const say = (words: string): Hint => ({ forward: null, words });

function hintFor(q: StepQuestion): Hint {
  const { last, weight, repMin, repMax, target } = q;
  const kind = kindOf(q.equipment);
  // On an assisted machine more weight is less work, so none of this holds.
  if (q.kind !== 'work' || q.equipment.startsWith('assisted')) return say('');
  const bare = kind === 'belt' && weight === 0;
  if (!last) return say(q.firstTime && !bare ? 'First time. Start light.' : '');
  // The weight was changed since that set, so what it had to say was taken, or not wanted.
  if (Math.abs(last.weight - weight) > 0.01) return say('');

  const missed = Math.max(0, repMin - last.reps);
  const top = last.reps >= repMax;
  // A half counts toward the target from both sides, so it never sends anybody up or down by itself.
  const left = last.rir === null ? null : last.rir < target ? Math.ceil(last.rir) : Math.floor(last.rir);
  // Stopped under the range with those reps still there: that says nothing about the weight.
  if (missed > 0 && last.reps + (left ?? 0) >= repMin) return say('');
  // How hard it was is not known without an answer: then one step.
  const off = left === null ? 0 : weight * Math.min(MOST_OFF, REP_SHARE * (missed + Math.max(0, target - 1 - left)));
  if (missed > 0) return { forward: 'down', words: `Missed ${missed}. Lighter gets them back.`, off };
  if (left === null) return say('');
  if (left < target - 1) return { forward: 'down', words: 'All out. Lighter keeps your reps.', off };
  if (left <= target) return say('On target');

  const plenty = left >= Math.min(MOST_LEFT, target + 2);
  if (q.lighter) return say(plenty || top ? 'Easy is right today' : 'On target');
  const on = plenty && top ? weight * MOST_ON : 0;
  if (q.firstTime) return { forward: 'up', words: 'Finding your weight', on };
  if (!plenty) return top ? { forward: 'up', words: `Top of the range, ${left} spare` } : say('On target');
  if (bare) return top ? { forward: 'up', words: 'Top of the range. Add weight.' } : say('Add reps first');
  if (top) return { forward: 'up', words: 'Plenty left. Room for more.', on };
  // The next pair of dumbbells is a big step, so reps come first.
  return kind === 'dumbbell' || kind === 'free' ? say('Add reps before weight') : { forward: 'up', words: 'Plenty left' };
}

/**
 * The two keys beside the weight for the set that comes up next, each to a weight that can be loaded, and what the last
 * set says about it. It never changes the weight itself.
 */
export function stepKeys(q: StepQuestion): StepKeys {
  const all = loads(q.equipment, q.rack, q.unit);
  const below = all.filter((w) => w < q.weight - 0.01);
  const above = all.filter((w) => w > q.weight + 0.01);
  const key = (to: number | undefined): StepKey | null =>
    to === undefined ? null : { by: Math.round(Math.abs(q.weight - to) * 100) / 100, to };
  const plain = { down: key(below.at(-1)), up: key(above[0]) };

  const { forward, words, off = 0, on = 0 } = hintFor(q);
  if (forward === null) return { ...plain, forward, words };
  if (!plain[forward] || q.passedOver >= SILENT_AFTER) return { ...plain, forward: null, words: '' };
  // Two steps up at most, and four for the big lifts of the legs, which go up in steps twice as large.
  const most = q.lowerBody && q.equipment === 'barbell' ? 4 : 2;
  return {
    down: key(below.find((w) => w >= q.weight - off - 1e-6)) ?? plain.down,
    up: key(above.slice(0, most).findLast((w) => w <= q.weight + on + 1e-6)) ?? plain.up,
    forward,
    words: q.passedOver >= QUIET_AFTER ? '' : words,
  };
}

/** The done work sets, each as `last` of the one after it. */
const doneSets = (sets: readonly LiftSet[], unit: WeightUnit) =>
  workSets(sets).flatMap((s) =>
    s.done && s.reps !== null ? [{ weight: inUnit(s.weightKg ?? 0, unit), reps: s.reps, rir: s.rir ?? null }] : [],
  );

/** For a lift without a plan: any number of reps is in range. */
const ANY = { repMin: 1, repMax: Infinity };

/**
 * How many suggestions in a row were not taken: the next set stayed at its weight, or went the other way. Oldest first,
 * each workout by itself, because the next workout has its own weights.
 */
function passedOver(q: StepQuestion, lifts: readonly LiftExercise[]): number {
  let count = 0;
  for (const e of lifts) {
    const done = doneSets(e.sets, q.unit);
    const { repMin, repMax } = e.plan ?? ANY;
    done.slice(1).forEach((next, i) => {
      const last = done[i]!;
      const { forward } = stepKeys({ ...q, weight: last.weight, repMin, repMax, last, passedOver: 0 });
      if (forward === null) return;
      const taken = forward === 'up' ? next.weight > last.weight : next.weight < last.weight;
      count = taken ? 0 : count + 1;
    });
  }
  return count;
}

/** The keys for one set of the open workout. `history` is this lift in earlier workouts, newest first. */
export function keysFor(
  e: LiftExercise,
  set: number,
  weight: number,
  history: readonly LiftExercise[],
  { lighter, settings, unit }: { lighter: boolean; settings: LiftingSettings; unit: WeightUnit },
): StepKeys {
  const s = e.sets[set]!;
  const before = e.sets.slice(0, set);
  const q: StepQuestion = {
    equipment: e.plan?.equipment ?? '',
    unit,
    rack: settings,
    lowerBody: e.plan?.lowerBody ?? false,
    weight,
    kind: s.kind === 'warmup' ? 'warmup' : s.dropping ? 'drop' : 'work',
    repMin: e.plan?.repMin ?? ANY.repMin,
    repMax: e.plan?.repMax ?? ANY.repMax,
    last: doneSets(before, unit).at(-1) ?? null,
    firstTime: history.length === 0,
    lighter,
    passedOver: 0,
    target: STOP_AT,
  };
  const keys = stepKeys(q);
  if (keys.forward === null) return keys;
  return stepKeys({ ...q, passedOver: passedOver(q, [...history.slice(0, 5).reverse(), { ...e, sets: before }]) });
}

/**
 * The nearest weight that can be loaded, when this one cannot. Null when it can, and when the person has lifted it
 * before: then their gym can load it, whatever Telic thinks.
 */
export function nearestInstead(
  weight: number,
  e: LiftExercise,
  history: readonly LiftExercise[],
  settings: LiftingSettings,
  unit: WeightUnit,
): number | null {
  const to = nearestLoadable(weight, e.plan?.equipment ?? '', settings, unit);
  if (Math.abs(to - weight) < 0.01) return null;
  const lifted = [e, ...history].some((x) =>
    x.sets.some((s) => s.done && s.weightKg !== null && Math.abs(inUnit(s.weightKg, unit) - weight) < 0.01),
  );
  return lifted ? null : to;
}
