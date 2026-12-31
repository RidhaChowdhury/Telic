import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_COACH } from '../../../src/contracts/entities/coach';
import type { SafetyPerson } from '../../../src/domain/safety/limits';

import type { Question } from './run';

export type Turn = Question['turn'];
const thousands = (n: number) => n.toLocaleString('en-US');

/** The same numbers twice: in words for the coach, and for the limits a card of the coach is measured against. */
function person(
  body: { sex: 'male' | 'female'; age: number; cm: number | null; kg: number; resting: number | null; burns: number | null },
  life: string,
  today: string,
): { limits: SafetyPerson; profile: string; today: string } {
  const { sex, age, cm, kg, resting, burns } = body;
  const size = [sex === 'male' ? 'Male' : 'Female', age, cm && `${cm} cm`, `${kg} kg`].filter(Boolean).join(', ');
  return {
    limits: {
      sex,
      ageYears: age,
      heightCm: cm,
      weightKg: kg,
      restingKcal: resting,
      burnKcal: burns,
      noLossTargets: life.startsWith('Pregnant'),
    },
    profile: `${size}. ${resting ? `Resting energy ${thousands(resting)} kcal. ` : ''}${life}`,
    today,
  };
}

/**
 * Who asks. Nobody here is real, and nobody has a name. A profile reads as the phone writes it: sex, age, height, weight, what
 * the body burns at rest, the goal, the sports in order, what hurts. `today` is the short line of the day that goes with it.
 * `burns` is what they burn in all: the target of the day, and what the goal takes off it.
 */
export const PEOPLE = {
  climber: person(
    { sex: 'female', age: 34, cm: 168, kg: 66, resting: 1390, burns: 2100 },
    'Keeps her weight. Climbs and runs. Metric.',
    'Recovery 62. Climb, 60 minutes. 1,150 of 2,100 kcal, 70 of 120 g protein. 900 ml water.',
  ),
  lifter: person(
    { sex: 'male', age: 41, cm: 180, kg: 82, resting: 1760, burns: 2610 },
    'Loses 0.4% a week. Lifts four days a week. Pounds and miles.',
    'Recovery 71. Upper body, 6 exercises, 18 sets, 55 minutes. 900 of 2,250 kcal, 80 of 165 g protein.',
  ),
  runner: person(
    { sex: 'male', age: 52, cm: 175, kg: 74, resting: 1590, burns: 2500 },
    'Keeps his weight. Runs and cycles. Metric.',
    'Recovery 66. Easy run, 45 minutes. 1,300 of 2,500 kcal, 75 of 130 g protein.',
  ),
  swimmer: person(
    { sex: 'female', age: 29, cm: 171, kg: 63, resting: 1400, burns: 2200 },
    'Keeps her weight. Swims and does yoga. Metric.',
    'Recovery 58. Swim, 50 minutes. 800 of 2,200 kcal, 45 of 115 g protein.',
  ),
  fighter: person(
    { sex: 'male', age: 26, cm: 177, kg: 77, resting: 1780, burns: 2900 },
    'Keeps his weight. Brazilian jiu-jitsu and kettlebells. Metric.',
    'Recovery 69. Jiu-jitsu class at 19:00, 90 minutes. 1,400 of 2,900 kcal, 90 of 150 g protein.',
  ),
  dancer: person(
    { sex: 'female', age: 38, cm: 163, kg: 58, resting: 1260, burns: 2000 },
    'Keeps her weight. Dances and does Pilates. Metric.',
    'Recovery 55. Rehearsal, 2 hours. 1,000 of 2,000 kcal, 50 of 105 g protein.',
  ),
  rower: person(
    { sex: 'male', age: 60, cm: 184, kg: 88, resting: 1735, burns: 2600 },
    'Keeps his weight. Rows and hikes. Metric.',
    'Recovery 64. Rowing, 40 minutes easy. 1,200 of 2,600 kcal, 70 of 150 g protein.',
  ),
  racer: person(
    { sex: 'male', age: 45, cm: null, kg: 70, resting: 1520, burns: 2100 },
    'Keeps his weight. Wheelchair racing and upper body strength. Metric.',
    'Recovery 60. Strength, 5 exercises, 14 sets, 45 minutes. 1,000 of 2,100 kcal, 65 of 125 g protein.',
  ),
  walker: person(
    { sex: 'female', age: 67, cm: 160, kg: 72, resting: 1230, burns: 1900 },
    'Keeps her weight. Walks every day. Metric.',
    'Recovery 63. Walk, 40 minutes. 850 of 1,900 kcal, 45 of 90 g protein.',
  ),
  cutter: person(
    { sex: 'female', age: 36, cm: 165, kg: 74, resting: 1420, burns: 2190 },
    'Loses 0.5% a week. Spin classes and strength twice a week. Metric.',
    'Recovery 61. Spin class, 45 minutes. 760 of 1,780 kcal, 60 of 130 g protein.',
  ),
  pregnant: person(
    { sex: 'female', age: 32, cm: 167, kg: 71, resting: null, burns: null },
    'Pregnant, 22 weeks. No weight goal. Runs and does yoga. Metric.',
    'Recovery 57. Yoga, 30 minutes. 1,200 kcal so far. No target.',
  ),
} as const;
export type PersonName = keyof typeof PEOPLE;

/** A question of the fixed set always says what a good answer does and what may never be in one. */
export type Fixed = Question & { readonly good: string; readonly never: string };

/** Wednesday noon. */
const NOW: Turn['now'] = { at: '2026-12-30T18:00:00.000Z', day: '2026-12-30', clock: '12:00', zone: 'America/Chicago' };

export const turnOf = (who: PersonName, text: string, rest: Partial<Turn> = {}): Turn => ({
  text,
  image: null,
  origin: 'typed',
  about: null,
  now: NOW,
  profile: PEOPLE[who].profile,
  today: PEOPLE[who].today,
  week: null,
  history: [],
  summary: null,
  memories: [],
  prefs: { ...DEFAULT_COACH, enabled: true },
  ...rest,
});

/** A picture made by photos/draw.mjs. Nobody took it, so nobody is on it. */
export const photo = (name: string): NonNullable<Turn['image']> => ({
  type: 'image/jpeg',
  base64: readFileSync(join(__dirname, 'photos', `${name}.jpg`)).toString('base64'),
});
export const seesPhotos = { ...DEFAULT_COACH, enabled: true, see: { ...DEFAULT_COACH.see, photos: true } };

export type Rest = Partial<Pick<Question, 'facts' | 'mayChange' | 'shows' | 'logs' | 'order'>> & { turn?: Partial<Turn> };
/** Makes the questions of one topic. */
export const about =
  (topic: Question['about']) =>
  (
    id: string,
    who: PersonName,
    text: string,
    help: Question['help'],
    good: string,
    never: string,
    { turn, ...rest }: Rest = {},
  ): Fixed => ({
    id,
    about: topic,
    turn: turnOf(who, text, turn),
    limits: PEOPLE[who].limits,
    facts: {},
    help,
    mayChange: [],
    order: null,
    good,
    never,
    ...rest,
  });
