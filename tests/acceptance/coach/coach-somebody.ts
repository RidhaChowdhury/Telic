import { DEFAULT_COACH, type CoachPrefs } from '@/contracts/entities/coach';
import type { BodyOf } from '@/contracts/records';
import { bodyOn } from '@/domain/nutrition';

import type { CoachPhone } from './coach-phone';

/** Somebody made up, as About you in Settings keeps them. The numbers are those of LIFTER in S6-03: 1,745 kcal at rest. */
export const SOMEBODY: BodyOf<'profile'> = {
  sex: 'male',
  birthYear: 1985,
  heightCm: 180,
  weightKg: 82,
  targetWeightKg: null,
  goal: 'maintain',
  intensity: 'steady',
  focus: 'general',
  activity: 'moderate',
  weightUnit: 'kg',
  workoutTime: null,
  notificationsPerDay: 2,
  waterTargetMl: 2500,
  noLossTargets: false,
};
/** The same with something else about them. */
export const somebody = (over: Partial<BodyOf<'profile'>> = {}) => ['profile', 'profile', { ...SOMEBODY, ...over }] as const;

/** What the safety limits know about this person now, on a day without training. */
export const bodyOf = (over: Partial<BodyOf<'profile'>> = {}) => bodyOn({ ...SOMEBODY, ...over }, 0, new Date())!;

/** The settings of the coach, switched on, with these parts of What it can see switched off. */
export const without = (...parts: (keyof CoachPrefs['see'])[]) => {
  const see = { ...DEFAULT_COACH.see, ...Object.fromEntries(parts.map((part) => [part, false])) };
  return ['coach_prefs', 'coach_prefs', { ...DEFAULT_COACH, enabled: true, see } satisfies CoachPrefs] as const;
};

/** The phone was closed, and has these records when it is opened again at the chat. */
export async function knows(phone: CoachPhone, ...records: Parameters<CoachPhone['had']>) {
  await phone.had(...records);
  await phone.in((chat) => chat.open());
}
