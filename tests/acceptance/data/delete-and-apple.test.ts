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

it.each(['none', 'active'] as const)('[DATA-007] %s: it says that Apple Health keeps its copies', (state) => {
  expect(read(state)).toMatch(/Apple Health/);
});
