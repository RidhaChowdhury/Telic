import type { ConsentKind } from '@/contracts/consent';
import { RECORDS, type Kind } from '@/contracts/records';

/**
 * What a yes and a no mean, beyond sending: which switches there are, when a question has to be shown first, and what the
 * coach may be given.
 */
type Answers = Readonly<Partial<Record<ConsentKind, { readonly granted: boolean; readonly at: string }>>>;

/** Version of the words beside the switches and on the question for one kind. Change it with them. */
export const SWITCH_WORDING = '2026-12-31';

/** The switches under Sent to Telic that are always there. */
const ALWAYS: readonly ConsentKind[] = ['training', 'food', 'recovery', 'body', 'food_photo'];
/**
 * These are asked where they are first used, and nothing uses them yet. So a row shows only while a yes is stored, which
 * keeps a way to take it back.
 */
const WHILE_ON: readonly ConsentKind[] = ['coach', 'places'];

export const switchKinds = (answers: Answers): readonly ConsentKind[] => [
  ...ALWAYS,
  ...WHILE_ON.filter((k) => answers[k]?.granted),
];

/** Whether a feature has to put its question first. A place goes nowhere while nothing is backed up. */
export function mustAsk(answers: Answers, kind: ConsentKind): boolean {
  if (answers[kind]?.granted) return false;
  if (kind !== 'places') return true;
  return (['training', 'food', 'recovery', 'body'] as const).some((k) => answers[k]?.granted);
}

/**
 * Whether a question to the coach may hold records of this kind. It needs the yes to the coach, and a kind that was
 * switched off is left out. A kind that was never asked about is still the person's to ask about, except places.
 */
export function coachMayRead(answers: Answers, kind: Kind): boolean {
  const { coach, consent } = RECORDS[kind];
  if (!coach || answers.coach?.granted !== true) return false;
  return consent === 'places' ? answers.places?.granted === true : answers[consent]?.granted !== false;
}

/**
 * When an answer was given. The later answer counts on the server, so one never looks older than the one before it,
 * also on a phone whose clock was set back.
 */
export function answerTime(before: string | undefined, now: string): string {
  return new Date(Math.max(Date.parse(now), (Date.parse(before ?? '') || 0) + 1)).toISOString();
}
