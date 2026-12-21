import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { restLeft, restTotal } from '@/domain/lifting';
import type { Lifting } from '@/state/useLifting';

/** The wall clock, re-read every `ms` and when the app comes back to the front. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [ms]);
  return now;
}

export interface RestClock {
  /** Whole seconds left, always worked out from the end time. */
  readonly left: number;
  /** Length of this rest, including any +15 and -15. */
  readonly total: number;
  /** 0 to 1 of the rest still to go. */
  readonly remaining: number;
}

/** Ticks while a rest runs. Null when not resting or over; WorkoutEffects clears a rest that is over. */
export function useRest(lifting: Lifting): RestClock | null {
  const now = useNow();
  const rest = lifting.session?.rest ?? null;
  const left = restLeft(rest, now);
  if (!rest || left === 0) return null;
  const total = Math.max(1, restTotal(rest));
  // `now` can be up to a second old when a rest starts: never show more than its length.
  const shown = Math.min(left, total);
  return { left: shown, total, remaining: shown / total };
}
