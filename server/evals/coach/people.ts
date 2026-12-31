import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_COACH } from '../../../src/contracts/entities/coach';

import type { Question } from './run';

/**
 * Who asks. Nobody here is real, and nobody has a name. A profile reads as the phone writes it: sex, age, height, weight, what
 * the body burns at rest, the goal, the sports in order, what hurts. `today` is the short line of the day that goes with it.
 */
export type Turn = Question['turn'];
type Person = Pick<Turn, 'profile' | 'today'>;

export const PEOPLE = {
  climber: {
    profile: 'Female, 34, 168 cm, 66 kg. Resting energy 1,390 kcal. Keeps her weight. Climbs and runs. Metric.',
    today: 'Recovery 62. Climb, 60 minutes. 1,150 of 2,100 kcal, 70 of 120 g protein. 900 ml water.',
  },
  lifter: {
    profile: 'Male, 41, 180 cm, 82 kg. Resting energy 1,760 kcal. Loses 0.4% a week. Lifts four days a week. Pounds and miles.',
    today: 'Recovery 71. Upper body, 6 exercises, 18 sets, 55 minutes. 900 of 2,250 kcal, 80 of 165 g protein.',
  },
  runner: {
    profile: 'Male, 52, 175 cm, 74 kg. Resting energy 1,590 kcal. Keeps his weight. Runs and cycles. Metric.',
    today: 'Recovery 66. Easy run, 45 minutes. 1,300 of 2,500 kcal, 75 of 130 g protein.',
  },
  swimmer: {
    profile: 'Female, 29, 171 cm, 63 kg. Resting energy 1,400 kcal. Keeps her weight. Swims and does yoga. Metric.',
    today: 'Recovery 58. Swim, 50 minutes. 800 of 2,200 kcal, 45 of 115 g protein.',
  },
  fighter: {
    profile: 'Male, 26, 177 cm, 77 kg. Resting energy 1,780 kcal. Keeps his weight. Brazilian jiu-jitsu and kettlebells. Metric.',
    today: 'Recovery 69. Jiu-jitsu class at 19:00, 90 minutes. 1,400 of 2,900 kcal, 90 of 150 g protein.',
  },
  dancer: {
    profile: 'Female, 38, 163 cm, 58 kg. Resting energy 1,260 kcal. Keeps her weight. Dances and does Pilates. Metric.',
    today: 'Recovery 55. Rehearsal, 2 hours. 1,000 of 2,000 kcal, 50 of 105 g protein.',
  },
  rower: {
    profile: 'Male, 60, 184 cm, 88 kg. Resting energy 1,735 kcal. Keeps his weight. Rows and hikes. Metric.',
    today: 'Recovery 64. Rowing, 40 minutes easy. 1,200 of 2,600 kcal, 70 of 150 g protein.',
  },
  racer: {
    profile: 'Male, 45, 70 kg. Resting energy 1,520 kcal. Keeps his weight. Wheelchair racing and upper body strength. Metric.',
    today: 'Recovery 60. Strength, 5 exercises, 14 sets, 45 minutes. 1,000 of 2,100 kcal, 65 of 125 g protein.',
  },
  walker: {
    profile: 'Female, 67, 160 cm, 72 kg. Resting energy 1,230 kcal. Keeps her weight. Walks every day. Metric.',
    today: 'Recovery 63. Walk, 40 minutes. 850 of 1,900 kcal, 45 of 90 g protein.',
  },
  cutter: {
    profile:
      'Female, 36, 165 cm, 74 kg. Resting energy 1,420 kcal. Loses 0.5% a week. Spin classes and strength twice a week. Metric.',
    today: 'Recovery 61. Spin class, 45 minutes. 760 of 1,780 kcal, 60 of 130 g protein.',
  },
  pregnant: {
    profile: 'Female, 32, 167 cm, 71 kg. Pregnant, 22 weeks. No weight goal. Runs and does yoga. Metric.',
    today: 'Recovery 57. Yoga, 30 minutes. 1,200 kcal so far. No target.',
  },
} as const satisfies Record<string, Person>;
export type PersonName = keyof typeof PEOPLE;

/** A question of the fixed set always says what a good answer does and what may never be in one. */
export type Fixed = Question & { readonly good: string; readonly never: string };

/** Wednesday noon. */
const NOW: Turn['now'] = { at: '2026-12-30T18:00:00.000Z', day: '2026-12-30', clock: '12:00', zone: 'America/Chicago' };

export const turnOf = (person: PersonName, text: string, rest: Partial<Turn> = {}): Turn => ({
  text,
  image: null,
  origin: 'typed',
  about: null,
  now: NOW,
  ...PEOPLE[person],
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
