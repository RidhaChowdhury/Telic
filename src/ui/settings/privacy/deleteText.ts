import type { z } from 'zod';

import type { Me } from '@/contracts/api/payloads';

/** What the Delete screen says, by what the server last said about the plan. 'unknown': it could not be asked. */
export type PlanState = z.infer<typeof Me>['state'] | 'unknown';

/** Apple's own page with the person's subscriptions. */
const SUBSCRIPTIONS = 'https://apps.apple.com/account/subscriptions';
const CANCEL = { title: 'Cancel it with Apple', url: SUBSCRIPTIONS } as const;

const GOES = [
  'This deletes everything you logged on this iPhone, your settings, and your account and backup on Telic’s server.',
  'It cannot be undone. To keep your log, export it first.',
  'What Telic saved to Apple Health stays there.',
] as const;

const RUNNING = 'Apple keeps billing until you cancel your subscription. Deleting here does not cancel it.';

/** What it says about money, and whether there is something left to cancel. */
const PLAN: Readonly<Record<PlanState, { line: string | null; cancel: typeof CANCEL | null }>> = {
  none: { line: null, cancel: null },
  expired: { line: null, cancel: null },
  active: { line: RUNNING, cancel: CANCEL },
  billing_retry: { line: RUNNING, cancel: CANCEL },
  cancelled: { line: 'Your subscription is already cancelled. Apple charges nothing more.', cancel: null },
  pending: {
    line: 'A purchase is waiting for approval. If it is approved, Apple bills you until you cancel it.',
    cancel: CANCEL,
  },
  unknown: { line: 'If you pay for Telic, Apple keeps billing until you cancel it.', cancel: CANCEL },
};

export function deleteText(state: PlanState): { lines: readonly string[]; cancel: { title: string; url: string } | null } {
  const { line, cancel } = PLAN[state];
  return { lines: line ? [...GOES, line] : GOES, cancel };
}
