import { MIN_BASELINE_DAYS } from '@/domain/baseline';
import type { CoachLine, Directive } from '@/domain/coach';
import type { CoachPrefs } from '@/domain/log';
import type { DailyPlan } from '@/domain/plan';
import type { RecoveryResult } from '@/domain/types';

/**
 * What the Coach tab says about today. It has to be what Today says: the session is the plan's, and the day's sentence
 * is left out where Today leaves it out. The directive's own advice on training is the band's and knows nothing of the
 * plan, so it is never shown beside a plan that says something else.
 */
export type CoachCall =
  | {
      readonly kind: 'call';
      /** "Go hard today." Null on a day the plan holds back. */
      readonly sentence: string | null;
      /** "Easy run, 30 minutes" */
      readonly session: string;
      readonly detail: string;
      /** What the plan changed, and why. */
      readonly note: string | null;
      readonly lines: readonly CoachLine[];
    }
  /** The first week: the data is there, but too few nights for a baseline. */
  | { readonly kind: 'learning'; readonly nights: number; readonly needed: number }
  /** Nothing to go by for today. */
  | { readonly kind: 'none' };

export function coachCall(args: {
  plan: DailyPlan;
  /** Today's score, not the newest day's. */
  result: RecoveryResult | null;
  directive: Directive | null;
  /** Nights before today that count towards the baseline. */
  nights: number;
  onSkipped: CoachPrefs['onSkippedWorkout'];
}): CoachCall {
  const { plan, result, directive, nights, onSkipped } = args;
  // A score from sleep alone can exist this early. Today shows none, so there is no call either.
  if (nights < MIN_BASELINE_DAYS) return { kind: 'learning', nights, needed: MIN_BASELINE_DAYS };
  if (!directive || !result || result.score === null) return { kind: 'none' };
  // As on Today: a skipped day can hold a Push day at moderate, so nothing says to go hard over it.
  const heldBack = plan.band === 'push' && plan.note !== null && onSkipped === 'adjust';
  const { title, minutes } = plan.session;
  return {
    kind: 'call',
    sentence: heldBack ? null : directive.call,
    session: title.includes(', ') ? title : `${title}, ${minutes} minutes`,
    detail: plan.session.detail,
    note: plan.note,
    lines: directive.lines,
  };
}
