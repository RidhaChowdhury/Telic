import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { restLeft, restTotal, stopRest } from '@/domain/lifting';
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

/** Ticks while a rest runs and clears it at zero. Null when not resting. */
export function useRest(lifting: Lifting): RestClock | null {
  const now = useNow();
  const rest = lifting.session?.rest ?? null;
  const left = restLeft(rest, now);
  const over = rest !== null && left === 0;
  const { update } = lifting;
  useEffect(() => {
    if (over) update(stopRest);
  }, [over, update]);
  if (!rest || over) return null;
  const total = Math.max(1, restTotal(rest));
  return { left, total, remaining: Math.min(1, left / total) };
}
