/**
 * A pretend RevenueCat. It answers GET https://api.revenuecat.com/v1/subscribers/{our person id} and makes the messages
 * it sends to us. Shapes read on December 30, 2026, in RevenueCat's public documentation:
 * https://www.revenuecat.com/docs/api-v1/customers and https://www.revenuecat.com/docs/integrations/webhooks/sample-events
 * People, ids and dates are invented. Amounts of money are left null, as RevenueCat does when it knows none.
 */
export const REVENUECAT_KEY = 'revenuecat-key-for-tests';

/** What somebody bought. Times are ISO with milliseconds, as in our contracts. */
export interface Purchase {
  readonly product: 'pro_monthly' | 'pro_yearly';
  /** Paid until here. */
  readonly until: string;
  /** When the time that is now paid for was bought. A renewal moves it. */
  readonly boughtAt?: string;
  /** When it was bought for the first time. Apple keeps this through renewals and breaks. Left out: the same moment. */
  readonly firstBoughtAt?: string;
  readonly cancelledAt?: string;
  readonly refundedAt?: string;
  /** Apple could not take the money. `graceUntil` is Apple's extra time, when there is any. */
  readonly billingIssueAt?: string;
  readonly graceUntil?: string;
  /** What the product opens. Ours is `pro`. */
  readonly entitlement?: string;
}

/** RevenueCat writes its times without milliseconds. */
const seconds = (iso: string | undefined) => (iso === undefined ? null : iso.replace(/\.\d{3}Z$/, 'Z'));

const customer = (id: string, bought: Purchase | undefined, now: Date) => {
  const dates = bought && {
    expires_date: seconds(bought.until),
    grace_period_expires_date: seconds(bought.graceUntil),
    purchase_date: seconds(bought.boughtAt ?? '2026-12-30T17:55:00.000Z'),
  };
  return {
    request_date: seconds(now.toISOString()),
    request_date_ms: now.getTime(),
    subscriber: {
      entitlements: bought ? { [bought.entitlement ?? 'pro']: { ...dates, product_identifier: bought.product } } : {},
      first_seen: '2026-12-30T17:50:00Z',
      last_seen: '2026-12-30T17:55:00Z',
      management_url: null,
      non_subscriptions: {},
      original_app_user_id: id,
      original_application_version: null,
      original_purchase_date: null,
      other_purchases: {},
      subscriber_attributes: {},
      subscriptions: bought
        ? {
            [bought.product]: {
              ...dates,
              auto_resume_date: null,
              billing_issues_detected_at: seconds(bought.billingIssueAt),
              is_sandbox: false,
              original_purchase_date: seconds(bought.firstBoughtAt) ?? dates?.purchase_date,
              ownership_type: 'PURCHASED',
              period_type: 'normal',
              refunded_at: seconds(bought.refundedAt),
              store: 'app_store',
              store_transaction_id: '100000000000001',
              unsubscribe_detected_at: seconds(bought.cancelledAt),
            },
          }
        : {},
    },
  };
};

export type Trouble = 'no connection' | 'an error';

export class RevenueCat {
  /** Set it to make every question fail. */
  trouble: Trouble | null = null;
  /** The person ids we were asked about, in order. */
  readonly asked: string[] = [];
  /** Everything that was sent to RevenueCat, also what it did not answer. */
  readonly requests: { method: string; url: string; body: string }[] = [];
  private readonly customers = new Map<string, Purchase>();

  /** From now on this is what RevenueCat knows about a person. Null: nothing was ever bought. */
  knows(person: string, bought: Purchase | null) {
    if (bought) this.customers.set(person, bought);
    else this.customers.delete(person);
  }

  async answer(request: Request): Promise<Response> {
    this.requests.push({ method: request.method, url: request.url, body: await request.clone().text() });
    if (this.trouble === 'no connection') throw new TypeError('fetch failed');
    if (this.trouble === 'an error') return Response.json({ code: 7110, message: 'Internal server error.' }, { status: 500 });
    if (request.headers.get('Authorization') !== `Bearer ${REVENUECAT_KEY}`)
      return Response.json({ code: 7225, message: 'Invalid API Key.' }, { status: 401 });
    const id = /^\/v1\/subscribers\/([^/]+)$/.exec(new URL(request.url).pathname)?.[1];
    if (request.method !== 'GET' || !id) return Response.json({ code: 7117, message: 'Not found.' }, { status: 404 });
    const person = decodeURIComponent(id);
    this.asked.push(person);
    const bought = this.customers.get(person);
    // Somebody it has never heard of is made at once, and is not an error.
    return Response.json(customer(person, bought, new Date()), { status: bought ? 200 : 201 });
  }
}

export type MessageType = 'INITIAL_PURCHASE' | 'RENEWAL' | 'CANCELLATION' | 'BILLING_ISSUE' | 'EXPIRATION';

let sent = 0;

/** A message as RevenueCat sends it. `more` holds the fields that only this type has. */
export function message(type: MessageType, person: string, bought: Purchase, more: Record<string, unknown> = {}) {
  sent += 1;
  return {
    api_version: '1.0',
    event: {
      aliases: [person],
      app_id: 'app-for-tests',
      app_user_id: person,
      country_code: 'US',
      currency: null,
      entitlement_id: null,
      entitlement_ids: ['pro'],
      environment: 'PRODUCTION',
      event_timestamp_ms: Date.now(),
      expiration_at_ms: Date.parse(bought.until),
      id: `00000000-0000-4000-8000-${String(sent).padStart(12, '0')}`,
      is_family_share: false,
      offer_code: null,
      original_app_user_id: person,
      original_transaction_id: '100000000000001',
      period_type: 'NORMAL',
      presented_offering_id: 'default',
      price: null,
      price_in_purchased_currency: null,
      product_id: bought.product,
      purchased_at_ms: Date.parse(bought.boughtAt ?? '2026-12-30T17:55:00.000Z'),
      store: 'APP_STORE',
      subscriber_attributes: {},
      transaction_id: '100000000000001',
      type,
      ...more,
    },
  };
}
export type Message = ReturnType<typeof message>;
