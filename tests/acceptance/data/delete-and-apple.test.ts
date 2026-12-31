import type { z } from 'zod';

import type { Me } from '@/contracts/api/payloads';
import { deleteText } from '@/ui/settings/privacy/deleteText';

/**
 * DATA-007: what the Delete screen says about a subscription. `state` is what the server last said about the plan (Me).
 * The flow accept/delete.yml proves the screen for somebody without one.
 */
type PlanState = z.infer<typeof Me>['state'];
const read = (state: PlanState) => deleteText(state).lines.join(' ');

describe('with an active subscription', () => {
  // While a card is failing the subscription is still running, and Apple keeps trying to charge it.
  it.each(['active', 'billing_retry'] as const)(
    '[DATA-007] %s: it says that Apple keeps billing until it is cancelled',
    (state) => {
      expect(read(state)).toMatch(/Apple/);
      expect(read(state)).toMatch(/\bbill(s|ed|ing)?\b/i);
      expect(read(state)).toMatch(/\bcancel/i);
    },
  );

  it.each(['active', 'billing_retry'] as const)("[DATA-007] %s: a link opens Apple's page to cancel", (state) => {
    const { cancel } = deleteText(state);
    expect(cancel?.title).toMatch(/\S/);
    expect(cancel?.url).toMatch(/^(https|itms-apps):\/\/apps\.apple\.com\/account\/subscriptions/);
  });
});

describe('without a subscription', () => {
  it.each(['none', 'expired'] as const)('[DATA-007] %s: it does not speak of billing, and has no link to cancel', (state) => {
    expect(read(state)).not.toMatch(/\bbill(s|ed|ing)?\b/i);
    expect(deleteText(state).cancel).toBeNull();
  });
});

/**
 * Cancelled but paid for: Pro runs until the last paid day, and Apple charges nothing more. It may say that. `pending`,
 * a purchase that waits for somebody's approval, is a question for the owner (docs/build/BLOCKED.md).
 */
describe('with a subscription that was already cancelled', () => {
  it('[DATA-007] cancelled: it does not say that Apple keeps billing, or that anything is left to cancel', () => {
    expect(read('cancelled')).not.toMatch(/\b(keeps?|still|goes on|continues?)\b[^.]*\b(bill|charg)/i);
    expect(read('cancelled')).not.toMatch(/\b(until|unless) (you|it is|it's)\b[^.]*\bcancel/i);
  });

  it('[DATA-007] cancelled: it has no link to cancel', () => {
    expect(deleteText('cancelled').cancel).toBeNull();
  });
});

it.each(['none', 'active', 'cancelled'] as const)('[DATA-007] %s: it says that Apple Health keeps its copies', (state) => {
  expect(read(state)).toMatch(/Apple Health/);
});
