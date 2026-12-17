import type { CoachPrefs } from './log';
import type { DayKey } from './types';

/**
 * Earned autonomy (docs/PRD.md principle 2): when something happens that the
 * coach has no learned preference for, it asks once, stores the answer, and
 * prescribes from then on. Copy is written to inform, never to shame.
 */
export interface CoachQuestion {
  readonly id: 'skipped-workout' | 'missed-food';
  readonly text: string;
  readonly options: readonly { readonly label: string; readonly value: string }[];
}

const SNOOZE_DAYS = 3;

export function pendingQuestion(args: {
  today: DayKey;
  prefs: CoachPrefs;
  skippedYesterday: boolean;
  overYesterdayKcal: number | null;
}): CoachQuestion | null {
  const { today, prefs, skippedYesterday, overYesterdayKcal } = args;
  const snoozed = (id: string) => {
    const s = prefs.snoozed[id];
    if (!s) return false;
    const days = (new Date(today).getTime() - new Date(s).getTime()) / 86_400_000;
    return days < SNOOZE_DAYS;
  };
  if (skippedYesterday && prefs.onSkippedWorkout === null && !snoozed('skipped-workout')) {
    return {
      id: 'skipped-workout',
      text: 'Yesterday’s session didn’t happen. When that happens, what should I do?',
      options: [
        { label: 'Move it to today', value: 'push' },
        { label: 'Adjust the week', value: 'adjust' },
      ],
    };
  }
  if (overYesterdayKcal !== null && overYesterdayKcal >= 300 && prefs.onMissedFood === null && !snoozed('missed-food')) {
    return {
      id: 'missed-food',
      text: `Yesterday ran about ${Math.round(overYesterdayKcal / 10) * 10} kcal over target. How should I handle days like that?`,
      options: [
        { label: 'Trim tomorrow a little', value: 'tighten' },
        { label: 'Let it go', value: 'let-go' },
      ],
    };
  }
  return null;
}

export function answer(prefs: CoachPrefs, q: CoachQuestion['id'], value: string): CoachPrefs {
  if (q === 'skipped-workout' && (value === 'push' || value === 'adjust')) return { ...prefs, onSkippedWorkout: value };
  if (q === 'missed-food' && (value === 'tighten' || value === 'let-go')) return { ...prefs, onMissedFood: value };
  return prefs;
}

export function snooze(prefs: CoachPrefs, q: CoachQuestion['id'], today: DayKey): CoachPrefs {
  return { ...prefs, snoozed: { ...prefs.snoozed, [q]: today } };
}

/** Words the coach never uses (docs/PRD.md 4.6). Tests scan every coach string against this. */
export const BANNED_PHRASES = ['no excuse', 'lazy', 'cheat', 'bad food', 'failed', 'failure', 'guilt', 'do not waste'] as const;
