import type { ConsentKind } from '@/contracts/consent';
import { switchKind } from '@/state/consent';
import { logReducer, type LogState } from '@/state/logStore';

import { at } from './a-day';
import type { Phone } from './app';

/**
 * The switches under Sent to Telic. `switchKind(log, kind, on, time)` gives the action that a tap on one dispatches: the
 * answer with its time and the version of the text.
 */
export const answer = (s: LogState, kinds: readonly ConsentKind[], on: boolean, clock: string) =>
  kinds.reduce((state, kind) => logReducer(state, switchKind(state, kind, on, at(clock))), s);

/** The same on a whole phone. */
export async function flip(phone: Phone, kinds: readonly ConsentKind[], on: boolean, clock: string) {
  for (const kind of kinds) await phone.does(switchKind(phone.log, kind, on, at(clock)));
}
