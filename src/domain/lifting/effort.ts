import type { EffortScale } from './types';

/** The answers, as reps left. 4 means 4 or more. This is what is stored, whatever it is called on screen. */
export const EFFORTS = [0, 1, 2, 3, 4] as const;

/** RPE is only a way of showing reps left: this minus the reps left. */
const NOTHING_LEFT = 10;

/** One answer on its button: "8" or "2". The last one takes in everything easier: "≤6" or "4+". */
export const effortNumber = (rir: number, scale: EffortScale): string =>
  scale === 'rpe' ? `${rir >= 4 ? '≤' : ''}${NOTHING_LEFT - rir}` : `${rir}${rir >= 4 ? '+' : ''}`;

/** "RPE 8", "RIR 2". Null when effort was not logged. */
export const effortText = (rir: number | null | undefined, scale: EffortScale): string | null =>
  rir === null || rir === undefined ? null : `${scale.toUpperCase()} ${effortNumber(rir, scale)}`;

/** The same to be spoken: "RPE 6 or less", "RIR 4 or more". */
export function effortSpoken(rir: number | null | undefined, scale: EffortScale): string | null {
  if (rir === null || rir === undefined) return null;
  return scale === 'rpe' ? `RPE ${NOTHING_LEFT - rir}${rir >= 4 ? ' or less' : ''}` : `RIR ${rir}${rir >= 4 ? ' or more' : ''}`;
}

/** What is asked, with the end of the scale that explains it. */
export const effortQuestion = (scale: EffortScale): string =>
  scale === 'rpe' ? 'Effort in RPE: 10 is nothing left' : 'Effort in RIR: the reps you had left';
