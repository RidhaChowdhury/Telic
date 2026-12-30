import type { z } from 'zod';

import type { Effort, WorkoutSession } from '@/contracts/entities/training';
import type { BodyOf } from '@/contracts/records';

import { minutesBetween } from './dates';

/**
 * What a session counts for, the same way in every sport: minutes times effort (docs/specs/sports.md, part B 5).
 */
type Session = z.infer<typeof WorkoutSession>;

/** What a skipped effort counts as. */
const EFFORT_OF = { easy: 3, moderate: 5, hard: 8 } as const;

export interface SessionLoad {
  readonly load: number;
  /** The effort it was worked out with. `guessed`: from the kind of session, not from the person. */
  readonly effort: z.infer<typeof Effort>;
}

/** The minutes that were typed, else the moving time, else the clock. */
function minutesOf(s: Session, endedAt: string): number {
  if (typeof s.sport?.minutes === 'number') return s.sport.minutes;
  if (typeof s.run?.durationSec === 'number') return s.run.durationSec / 60;
  return Math.max(0, minutesBetween(new Date(s.startedAt), new Date(endedAt)));
}

/** Null while the session is going on. `planned` is the session of the plan that it came from. */
export function sessionLoad(session: Session, planned: Pick<BodyOf<'planned'>, 'effort'> | null): SessionLoad | null {
  if (session.endedAt === null) return null;
  const effort = session.effort ?? { value: EFFORT_OF[planned?.effort ?? 'moderate'], guessed: true };
  return { load: minutesOf(session, session.endedAt) * effort.value, effort };
}
