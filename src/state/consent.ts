import type { ConsentKind } from '@/contracts/consent';
import type { Kind } from '@/contracts/records';
import * as rules from '@/domain/consent';

import { hasYes, type LogAction, type LogState } from './logStore';

/** The switches under Sent to Telic, read from the log. The rules are in src/domain/consent.ts. */

export const sentToTelic = (s: LogState) => rules.switchKinds(s.consents).map((kind) => ({ kind, on: hasYes(s, kind) }));

/** What a tap on a switch stores. */
export const switchKind = (
  s: LogState,
  kind: ConsentKind,
  on: boolean,
  now: string,
): Extract<LogAction, { type: 'consent' }> => ({
  type: 'consent',
  kinds: [kind],
  granted: on,
  at: rules.answerTime(s.consents[kind]?.at, now),
  wording: rules.SWITCH_WORDING,
});

export const mustAsk = (s: LogState, kind: ConsentKind) => rules.mustAsk(s.consents, kind);

/** The coach has to ask this before it puts a record into a question. */
export const coachMayRead = (s: LogState, kind: Kind) => rules.coachMayRead(s.consents, kind);
