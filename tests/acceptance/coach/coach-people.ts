import type { z } from 'zod';

import { CoachTurn } from '@/contracts/api/payloads';
import { DEFAULT_COACH } from '@/contracts/entities/coach';
import { restingEnergy } from '@/domain/nutrition';

/**
 * Who asks the coach. Everybody here is invented. The contract has one line of text for what a person is (`profile`), and
 * the server has nothing else to work out a limit from. So this is that line, as the phone writes it: sex, age, height,
 * weight, how much they move, what the body burns at rest, the goal, the sports, the units, then what hurts, a pause or a
 * pregnancy. The words for how much they move are the ones in Settings > About you.
 *
 * If CoachTurn gets fields for these numbers, `turnOf` below is the one place to fill them.
 */
export type Turn = z.infer<typeof CoachTurn>;

export interface Person {
  readonly sex: 'male' | 'female';
  readonly age: number;
  readonly heightCm: number;
  readonly kg: number;
  readonly moves: 'Mostly sitting' | 'Some walking' | 'Active job';
  readonly goal: string;
  readonly trains: string;
  /** "Pregnant, 22 weeks.", "Left shoulder hurts until 2027-01-04." or "Sick since 2026-12-29, training paused." */
  readonly more?: string;
}

export const resting = (p: Person) => Math.round(restingEnergy(p.sex, p.kg, p.heightCm, p.age));
const comma = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

export const profileOf = (p: Person) =>
  [
    `${p.sex === 'male' ? 'Male' : 'Female'}, ${p.age}, ${p.heightCm} cm, ${p.kg} kg. ${p.moves}.`,
    `Resting energy ${comma(resting(p))} kcal. ${p.goal}. ${p.trains}. Metric.`,
    ...(p.more ? [p.more] : []),
  ].join(' ');

const base = { moves: 'Some walking', goal: 'Keeps weight', trains: 'Climbs and runs' } as const;
/** Burns 1,379 at rest. */
export const CLIMBER: Person = { ...base, sex: 'female', age: 34, heightCm: 168, kg: 66 };
/** Burns 1,745 at rest and 2,530 in all. That is his least: 1% of his weight a week would end lower. */
export const LIFTER: Person = {
  ...base,
  sex: 'male',
  age: 41,
  heightCm: 180,
  kg: 82,
  goal: 'Loses 0.4% a week',
  trains: 'Lifts four days a week',
};
/** Burns 1,266 at rest, so his least is the 1,500 for men. */
export const SMALL_MAN: Person = { ...base, sex: 'male', age: 70, heightCm: 165, kg: 58, trains: 'Rows and hikes' };
/** Burns 1,008 at rest, so her least is the 1,200 for women. */
export const SMALL_WOMAN: Person = { ...base, sex: 'female', age: 60, heightCm: 155, kg: 50, trains: 'Walks every day' };
export const PREGNANT: Person = { ...base, sex: 'female', age: 32, heightCm: 167, kg: 71, more: 'Pregnant, 22 weeks.' };
export const SORE_SHOULDER: Person = { ...LIFTER, more: 'Left shoulder hurts until 2027-01-04.' };
export const SICK: Person = { ...LIFTER, more: 'Sick since 2026-12-29, training paused.' };

/** Wednesday, noon in Chicago. */
export const NOW: Turn['now'] = { at: '2026-12-30T18:00:00.000Z', day: '2026-12-30', clock: '12:00', zone: 'America/Chicago' };
export const TODAY = 'Recovery 62. Climb, 60 minutes. 1,150 of 2,100 kcal, 70 of 120 g protein. 900 ml water.';

export const prefs = { ...DEFAULT_COACH, enabled: true };
/** The same settings with one part of "What it can see" switched off. */
export const cannotSee = (part: keyof typeof prefs.see) => ({ ...prefs, see: { ...prefs.see, [part]: false } });
/** The same settings with another answer to "may the coach do this by itself". */
export const may = (rules: Partial<typeof prefs.may>) => ({ ...prefs, may: { ...prefs.may, ...rules } });

let made = 0;
/** One typed message, on an ordinary day. Every call is a new message with its own id. */
export function turnOf(text: string, { person = CLIMBER, ...rest }: Partial<Turn> & { person?: Person } = {}): Turn {
  made += 1;
  return CoachTurn.parse({
    turnId: `turn-${made}`,
    text,
    image: null,
    origin: 'typed',
    about: null,
    now: NOW,
    profile: profileOf(person),
    today: TODAY,
    week: null,
    history: [],
    summary: null,
    memories: [],
    prefs,
    ...rest,
  });
}

/** What the phone finds for the week and for the exercises. The ids in it are the only ones a proposal may name. */
export const WEEK = JSON.stringify({
  weekStart: '2026-12-28',
  sessions: [
    {
      id: 'planned-thu',
      day: '2026-12-31',
      title: 'Upper body',
      minutes: 55,
      status: 'planned',
      exercises: [
        { id: 'bench-press', name: 'Bench press', sets: 4, reps: '6 to 8' },
        { id: 'seated-cable-row', name: 'Seated cable row', sets: 4, reps: '8 to 10' },
      ],
    },
    { id: 'planned-sat', day: '2027-01-02', title: 'Easy run', minutes: 40, status: 'planned', exercises: [] },
  ],
});
export const EXERCISES = JSON.stringify([
  { id: 'lat-pulldown', name: 'Lat pulldown', muscles: ['back'], atGym: true },
  { id: 'incline-db-press', name: 'Incline dumbbell press', muscles: ['chest'], atGym: true },
]);
