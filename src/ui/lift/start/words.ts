import type { ExercisePlan } from '@/domain/lifting';
import type { Changed, LiftDay } from '@/domain/lifting/day';
import { longDay } from '@/domain/lifting/history';
import type { SessionPreview } from '@/domain/lifting/programEdit';
import { addDays, shortDay } from '@/domain/dates';
import type { DayKey } from '@/domain/types';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "6 lifts · 17 sets · about 65 min" */
export const previewLine = (p: SessionPreview) =>
  [plural(p.lifts, 'lift'), plural(p.sets, 'set'), p.minutes > 0 ? `about ${p.minutes} min` : null].filter(Boolean).join(' · ');

const reps = (l: ExercisePlan) => (l.repMin === l.repMax ? `${l.repMin}` : `${l.repMin} to ${l.repMax}`);
/** "4 sets · 6 to 8" */
export const setsShown = (l: ExercisePlan, sets: number) => `${plural(sets, 'set')} · ${reps(l)}`;
/** "4 sets of 6 to 8 reps" */
export const setsSpoken = (l: ExercisePlan, sets: number) => `${plural(sets, 'set')} of ${reps(l)} reps`;

/** "a, b and c" */
export const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "tomorrow", "Friday", or the date when it is a week away or more. */
export function whenDay(day: DayKey, today: DayKey): string {
  if (day === addDays(today, 1)) return 'tomorrow';
  return day < addDays(today, 7) ? longDay(day).split(',')[0]! : shortDay(day);
}

/** "Next: Upper, tomorrow" */
export const nextLine = (next: NonNullable<LiftDay['next']>, today: DayKey) =>
  next.day ? `Next: ${next.name}, ${whenDay(next.day, today)}` : `Next: ${next.name}`;

/** What a lift for these muscles is called. */
const LIFT_FOR: Readonly<Record<string, string>> = {
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulder',
  legs: 'leg',
  arms: 'arm',
  core: 'core',
};

const are = (names: readonly string[]) => (names.length === 1 ? 'is' : 'are');
interface Out {
  readonly out: readonly ExercisePlan[];
  /** Muscles nothing is left for. */
  readonly groups?: readonly string[];
}
const out = ({ out: lifts, groups = [] }: Out) => {
  const names = [...new Set(lifts.map((l) => l.name))];
  const none = groups.flatMap((g) => (LIFT_FOR[g] ? [LIFT_FOR[g]] : []));
  return [
    names.length ? `${listed(names)} ${are(names)} out.` : '',
    none.length ? `No ${none.length < 2 ? none[0] : `${none.slice(0, -1).join(', ')} or ${none.at(-1)}`} lift is left.` : '',
  ]
    .filter(Boolean)
    .join(' ');
};

/** What hurts, and what that takes out: "Your shoulder hurts", "Barbell Bench Press is out. No chest lift is left." */
export function hurtText(hurts: Out & { readonly parts: readonly string[] }): {
  readonly title: string;
  readonly detail: string;
} {
  return { title: `Your ${listed(hurts.parts)} ${hurts.parts.length === 1 ? 'hurts' : 'hurt'}`, detail: out(hurts) };
}

/** The other reasons why today is not as planned, one sentence or two each. */
export function otherReasons({ trip, short, back }: Changed): string[] {
  return [
    trip
      ? [
          trip.hotel ? 'Away, with a hotel gym.' : 'Away, without a gym.',
          ...trip.swapped.map((s) => `${s.to} for ${s.from}.`),
          out(trip),
        ]
          .filter(Boolean)
          .join(' ')
      : null,
    short ? `You have ${short.minutes} minutes today. ${out(short)}` : null,
    back ? 'Your first week back, so fewer sets.' : null,
  ].filter((x) => x !== null);
}
