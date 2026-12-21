import { useSyncExternalStore } from 'react';

/** What WorkoutEffects found out about iOS settings. Only it writes; screens read through useTimerNotice. */
interface TimerNoticeState {
  /** The user said no to notifications in iOS. */
  readonly alertsOff: boolean;
  /** Live Activities are off for Telic in iOS, and the user wants the Lock Screen countdown. */
  readonly countdownOff: boolean;
}

let state: TimerNoticeState = { alertsOff: false, countdownOff: false };
const listeners = new Set<() => void>();

export function setTimerNoticeState(next: TimerNoticeState): void {
  if (next.alertsOff === state.alertsOff && next.countdownOff === state.countdownOff) return;
  state = next;
  listeners.forEach((l) => l());
}

export const getTimerNoticeState = (): TimerNoticeState => state;

/** The line to show, or null when nothing is off. */
export function timerNoticeText(s: TimerNoticeState): string | null {
  if (s.alertsOff && s.countdownOff) return 'Rest alerts and the Lock Screen countdown are off in iPhone Settings.';
  if (s.alertsOff) return 'Rest alerts are off. Turn them on in iPhone Settings.';
  if (s.countdownOff) return 'Lock Screen countdown is off in iPhone Settings.';
  return null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** A short line for the workout screen when rest alerts or the Lock Screen countdown are off on this iPhone. Null when all is well. */
export function useTimerNotice(): string | null {
  return timerNoticeText(useSyncExternalStore(subscribe, getTimerNoticeState, getTimerNoticeState));
}
