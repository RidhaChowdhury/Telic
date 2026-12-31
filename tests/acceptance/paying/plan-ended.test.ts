import type { ConsentKind } from '@/contracts/consent';

import { ONE_OF_EACH } from '../data/one-of-each';
import { at, edit, push, readAll } from '../data/two-phones';

import { message, type MessageType, type Purchase } from './revenuecat';
import { CLOSED, clockAt, OPEN, PayingServer, type PayingPhone } from './server';

/** PAY-004. A plan that ran until January 29 comes to its end, in every way it can, and RevenueCat tells the server. */
const UNTIL = '2027-01-29T18:00:00.000Z';
const MONTHLY: Purchase = { product: 'pro_monthly', until: UNTIL };
const APPLE_ID = '000000.test';

interface End {
  readonly toldAt: string;
  readonly type: MessageType;
  readonly bought: Purchase;
  readonly more: Record<string, unknown>;
}
const ENDS: [string, End][] = [
  [
    'ended after it was cancelled',
    {
      toldAt: '2027-01-29T18:05:00.000Z',
      type: 'EXPIRATION',
      bought: { ...MONTHLY, cancelledAt: '2027-01-10T09:00:00.000Z' },
      more: { expiration_reason: 'UNSUBSCRIBE' },
    },
  ],
  [
    'was refunded, and now ends on the day of the refund',
    {
      toldAt: '2027-01-05T09:05:00.000Z',
      type: 'CANCELLATION',
      bought: { ...MONTHLY, until: '2027-01-05T09:00:00.000Z', refundedAt: '2027-01-05T09:00:00.000Z' },
      more: { cancel_reason: 'CUSTOMER_SUPPORT' },
    },
  ],
  [
    'was refunded, with its old last day still ahead',
    {
      toldAt: '2027-01-05T09:05:00.000Z',
      type: 'CANCELLATION',
      bought: { ...MONTHLY, refundedAt: '2027-01-05T09:00:00.000Z' },
      more: { cancel_reason: 'CUSTOMER_SUPPORT' },
    },
  ],
  [
    'was not paid by the end of its grace time',
    {
      toldAt: '2027-02-14T18:05:00.000Z',
      type: 'EXPIRATION',
      bought: { ...MONTHLY, billingIssueAt: UNTIL, graceUntil: '2027-02-14T18:00:00.000Z' },
      more: { expiration_reason: 'BILLING_ERROR' },
    },
  ],
  [
    'was not paid and had no grace time',
    {
      toldAt: '2027-01-29T18:05:00.000Z',
      type: 'EXPIRATION',
      bought: { ...MONTHLY, billingIssueAt: UNTIL },
      more: { expiration_reason: 'BILLING_ERROR' },
    },
  ],
];

let server: PayingServer;
let phone: PayingPhone;

const ends = async ({ toldAt, type, bought, more }: End) => {
  clockAt(toldAt);
  await server.changes(phone, type, bought, more);
};

beforeEach(async () => {
  server = new PayingServer();
  phone = await server.subscriber(APPLE_ID, MONTHLY);
});
afterEach(() => server.close());

describe('the server is told that a plan', () => {
  it.each(ENDS)('[PAY-004] %s: every paid part closes, and no model is called', async (_, end) => {
    await ends(end);
    expect(await server.paidParts(phone)).toEqual(CLOSED);
    expect(server.others).toEqual([]);
  });

  it.each(ENDS)('[PAY-004] %s: the phone is told that the plan has ended', async (_, end) => {
    await ends(end);
    expect(await server.me(phone)).toMatchObject({ plan: 'free', state: 'expired' });
  });

  it('[PAY-004] is gone from this person altogether: every paid part closes', async () => {
    clockAt('2027-01-05T09:05:00.000Z');
    server.revenueCat.knows(server.person(phone), null);
    await phone.send('POST', '/v1/plan/refresh');
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });
});

describe('what a person logged, when their plan ends', () => {
  const YESES: ConsentKind[] = ['training', 'food', 'recovery', 'body', 'places'];
  const logged = async () => {
    const { bodies, versions, deleted } = await readAll(phone);
    return { bodies, versions, deleted, yeses: (await server.me(phone)).consents };
  };

  beforeEach(async () => {
    for (const kind of YESES) await phone.answer(kind, true, at('07:00'));
    const { accepted } = await push(phone, ...ONE_OF_EACH.map((s) => edit(s.id, s.body, at('09:00'), 0)));
    if (accepted.length !== ONE_OF_EACH.length) throw new Error('Not every kind of record was taken');
  });

  it.each(ENDS)('[PAY-004] %s: every log, plan, target and yes is still there as it was', async (_, end) => {
    const before = await logged();
    await ends(end);
    await server.paidParts(phone);
    expect(await logged()).toEqual(before);
  });

  it('[PAY-004] logging goes on: a drink is still taken and given back', async () => {
    await ends(ENDS[0]![1]);
    const drink = { id: 'after', day: '2027-01-29', at: '2027-01-29T18:04:00.000Z', ml: 330, vessel: null };
    const answer = await push(phone, edit('water:after', drink, '2027-01-29T18:04:00.000Z', 0));
    expect(answer.accepted).toEqual(['water:after']);
    expect((await readAll(phone)).bodies).toMatchObject({ 'water:after': drink });
  });
});

describe('a plan that has not ended', () => {
  const CANCELLED = { ...MONTHLY, cancelledAt: '2027-01-10T09:00:00.000Z' };
  const cancel = async () => {
    clockAt('2027-01-10T09:01:00.000Z');
    await server.changes(phone, 'CANCELLATION', CANCELLED, { cancel_reason: 'UNSUBSCRIBE' });
  };

  it('[PAY-004] is cancelled: paid parts stay open until the last day that is paid for', async () => {
    await cancel();
    clockAt('2027-01-29T17:59:59.000Z');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-004] is cancelled: the phone is told until when it runs', async () => {
    await cancel();
    expect(await server.me(phone)).toMatchObject({ plan: 'pro', state: 'cancelled', endsAt: UNTIL });
  });

  it('[PAY-004] stays open when the plan of somebody else ends', async () => {
    const other = await server.subscriber('000001.test', MONTHLY);
    clockAt('2027-01-05T09:05:00.000Z');
    await server.changes(other, 'CANCELLATION', { ...MONTHLY, refundedAt: '2027-01-05T09:00:00.000Z' });
    expect(await server.paidParts(other)).toEqual(CLOSED);
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });
});

describe('messages from RevenueCat that come late, twice or never', () => {
  const CANCELLED = { ...MONTHLY, cancelledAt: '2027-01-10T09:00:00.000Z' };
  const RENEWED: Purchase = { ...MONTHLY, until: '2027-02-28T18:00:00.000Z' };

  it.each(['no connection', 'an error'] as const)(
    '[PAY-004] a refund that could not be looked up, because of %s, counts once RevenueCat sends it again',
    async (trouble) => {
      clockAt('2027-01-05T09:05:00.000Z');
      server.revenueCat.trouble = trouble;
      const refunded = { ...MONTHLY, refundedAt: '2027-01-05T09:00:00.000Z' };
      const { event, first } = await tellWithoutLooking(refunded);
      server.revenueCat.trouble = null;
      clockAt('2027-01-05T09:10:00.000Z');
      // RevenueCat sends again only what was not answered with 200.
      if (first !== 200) expect((await server.tell(event)).status).toBe(200);
      expect(await server.paidParts(phone)).toEqual(CLOSED);
    },
  );
  const tellWithoutLooking = async (bought: Purchase) => {
    const person = server.person(phone);
    server.revenueCat.knows(person, bought);
    const event = message('CANCELLATION', person, bought, { cancel_reason: 'CUSTOMER_SUPPORT' });
    return { event, first: (await server.tell(event)).status };
  };

  it('[PAY-004] the end came, and no message did: the next paid request finds it closed', async () => {
    server.revenueCat.knows(server.person(phone), CANCELLED);
    clockAt(UNTIL);
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-004] a renewal whose message was lost keeps every paid part open', async () => {
    server.revenueCat.knows(server.person(phone), RENEWED);
    clockAt('2027-01-29T18:00:01.000Z');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-004] an old end that arrives after a new purchase closes nothing', async () => {
    clockAt('2027-01-29T18:05:00.000Z');
    const old = await server.changes(phone, 'EXPIRATION', CANCELLED, { expiration_reason: 'UNSUBSCRIBE' });
    clockAt('2027-01-30T08:00:00.000Z');
    await server.changes(phone, 'RENEWAL', RENEWED);
    const late = { ...old, event: { ...old.event, id: '00000000-0000-4000-9000-000000000001' } };
    expect((await server.tell(late)).status).toBe(200);
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-004] the same message twice is answered 200 both times and closes once', async () => {
    clockAt('2027-01-29T18:05:00.000Z');
    const event = await server.changes(phone, 'EXPIRATION', CANCELLED, { expiration_reason: 'UNSUBSCRIBE' });
    expect(await server.tell(event)).toEqual({ status: 200, body: { ok: true } });
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });
});

describe('the end came and no message did', () => {
  it.each([null, 'no connection', 'an error'] as const)(
    '[PAY-004] two months later the phone is told that the plan has ended, before anything paid was asked for (trouble: %s)',
    async (trouble) => {
      server.revenueCat.knows(server.person(phone), { ...MONTHLY, cancelledAt: '2027-01-10T09:00:00.000Z' });
      server.revenueCat.trouble = trouble;
      clockAt('2027-03-29T18:00:00.000Z');
      expect(await server.me(phone)).toMatchObject({ plan: 'free', state: 'expired' });
    },
  );
});

describe.each(['no connection', 'an error'] as const)('the end came while RevenueCat answered with %s', (trouble) => {
  beforeEach(() => {
    server.revenueCat.trouble = trouble;
  });

  it('[PAY-004] before the end, nobody has to be asked: paid parts are open', async () => {
    clockAt('2027-01-29T17:59:00.000Z');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-004] 2 days after the end the last answer still holds', async () => {
    clockAt('2027-01-31T18:00:00.000Z');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-004] 4 days after the end it does not hold any more', async () => {
    clockAt('2027-02-02T18:00:00.000Z');
    expect(Object.values(await server.paidParts(phone))).not.toContain('open');
    expect(server.others).toEqual([]);
  });

  it('[PAY-004] a plan that is known to have ended is not opened by it', async () => {
    server.revenueCat.trouble = null;
    await ends(ENDS[2]![1]);
    server.revenueCat.trouble = trouble;
    clockAt('2027-01-06T09:00:00.000Z');
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });
});
