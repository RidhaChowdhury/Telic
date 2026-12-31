import type { CustomerInfo, PurchasesOfferings, PurchasesPackage, PurchasesStoreProduct } from 'react-native-purchases';

import { message, type Purchase } from './revenuecat';
import type { PayingServer } from './server';

/**
 * A pretend App Store for one Apple ID, with RevenueCat's package react-native-purchases 11 in front of it. Several phones
 * may use it, as with one Apple ID. It keeps to what the package's own types say, and is as strict where a mistake would
 * cost a person money: nothing works before `configure`, a refusal comes with RevenueCat's code, and a purchase that is
 * asked for twice is charged twice.
 *
 * It knows no price. The words below stand where the App Store puts an amount, so a test sees whether the app shows what
 * the store said. The numbers beside them are in XTS, which ISO 4217 keeps for tests and which is no money.
 */
export type Plan = 'yearly' | 'monthly';
export interface Prices {
  readonly yearly: string;
  readonly monthly: string;
}
export const PRICES: Prices = { yearly: '<the price of a year>', monthly: '<the price of a month>' };
/** The same two plans in the App Store of another country. */
export const ELSEWHERE: Prices = { yearly: '<le prix d’un an>', monthly: '<le prix d’un mois>' };

/** What happens in Apple's payment sheet. `belongs to somebody else`: this Apple ID pays for another Telic account. */
export type InTheSheet =
  'they pay' | 'they close it' | 'the payment fails' | 'it waits for approval' | 'belongs to somebody else';

const PRODUCT = { yearly: 'pro_yearly', monthly: 'pro_monthly' } as const;
const planOf = (product: string): Plan => (product === PRODUCT.yearly ? 'yearly' : 'monthly');
const ANONYMOUS = '$RCAnonymousID:00000000000000000000000000000000';

/** The codes are PURCHASES_ERROR_CODE of the package. */
const REFUSED = {
  closed: ['1', 'PURCHASE_CANCELLED_ERROR'],
  failed: ['2', 'STORE_PROBLEM_ERROR'],
  owned: ['6', 'PRODUCT_ALREADY_PURCHASED_ERROR'],
  'somebody else': ['7', 'RECEIPT_ALREADY_IN_USE_ERROR'],
  offline: ['10', 'NETWORK_ERROR'],
  waits: ['20', 'PAYMENT_PENDING_ERROR'],
  'no connection': ['35', 'OFFLINE_CONNECTION_ERROR'],
} as const;
export type Offline = 'offline' | 'no connection';

const refusal = (why: keyof typeof REFUSED) => {
  const [code, readableErrorCode] = REFUSED[why];
  const said = `Pretended by the tests: ${readableErrorCode}`;
  const more = { userInfo: { readableErrorCode }, underlyingErrorMessage: said, userCancelled: why === 'closed' };
  return Object.assign(new Error(said), { code, readableErrorCode, ...more });
};

const seconds = (iso: string) => iso.replace(/\.\d{3}Z$/, 'Z');
const later = (iso: string, plan: Plan) => {
  const until = new Date(iso);
  if (plan === 'yearly') until.setUTCFullYear(until.getUTCFullYear() + 1);
  else until.setUTCMonth(until.getUTCMonth() + 1);
  return until.toISOString();
};

type Listener = (info: CustomerInfo) => void;

export class AppStore {
  /** Null: the store answers, and has nothing to sell. */
  prices: Prices | null = PRICES;
  /** No signal, and which of RevenueCat's two codes for it the package gives. */
  offline: Offline | null = null;
  /** The store does not answer at all until this is false again. */
  silent = false;
  /** False: somebody turned purchases off in Screen Time. */
  mayPay = true;
  next: InTheSheet = 'they pay';
  /** Runs while Apple's sheet is up. */
  whileItIsUp: () => void | Promise<void> = () => undefined;
  /** Runs when Apple has taken the money, before the app hears of it. */
  onceItIsPaid: () => void = () => undefined;
  /** False: RevenueCat's servers have not heard of a purchase yet, though the phone has. `reachesRevenueCat` ends that. */
  heardAtOnce = true;

  /** Each time Apple's payment sheet came up, and for what. */
  readonly sheets: Plan[] = [];
  /** Each time money was taken, and for what. */
  readonly charged: Plan[] = [];
  /** The ids RevenueCat was given for whoever bought or restored. */
  readonly ids: string[] = [];
  /** How often Apple's own page for subscriptions was opened. */
  managed = 0;
  /** How often Apple was asked what this Apple ID has bought. Apple may ask for a password each time. */
  restored = 0;

  private owns: { readonly bought: Purchase; under: string } | null = null;
  private waiting: { readonly plan: Plan; readonly under: string } | null = null;
  private listeners: Listener[] = [];
  private id: string | null = null;
  private unanswered: (() => void)[] = [];

  constructor(private readonly server: PayingServer) {}

  // ---------- what happens outside the app ----------

  /** This Apple ID bought a plan earlier, on another phone, under this person id. `until`: when it ends, if not later on. */
  async boughtBefore(person: string, plan: Plan, until = later(new Date().toISOString(), plan)) {
    const bought: Purchase = { product: PRODUCT[plan], until, boughtAt: new Date().toISOString() };
    this.owns = { bought, under: person };
    await this.server.changesUnder(person, 'INITIAL_PURCHASE', bought);
  }

  /** Somebody in the family says yes to a purchase that waits. Resolves when RevenueCat has told our server. */
  async approves() {
    if (!this.waiting) throw new Error('Nothing waits for approval');
    const { plan, under } = this.waiting;
    this.waiting = null;
    this.pays(plan, under);
    await this.reachesRevenueCat();
  }

  /** RevenueCat's servers hear of what was bought, tell our server and the phone. */
  async reachesRevenueCat() {
    if (!this.owns) throw new Error('Nothing was bought');
    const { bought, under } = this.owns;
    this.server.revenueCat.knows(under, bought);
    await this.server.tell(message('INITIAL_PURCHASE', under, bought));
    this.tellsTheApp();
  }

  /** The store answers whoever waited for it. */
  answers() {
    this.silent = false;
    for (const go of this.unanswered.splice(0)) go();
  }

  /** Telic was closed, or sleeps in the background: it hears nothing until it asks. */
  appIsGone() {
    this.listeners = [];
  }

  private tellsTheApp() {
    for (const listener of this.listeners) listener(this.info());
  }

  private pays(plan: Plan, under: string) {
    const now = new Date().toISOString();
    this.owns = { bought: { product: PRODUCT[plan], until: later(now, plan), boughtAt: now }, under };
    this.charged.push(plan);
    if (this.heardAtOnce) this.server.revenueCat.knows(under, this.owns.bought);
  }

  private get active() {
    return this.owns !== null && Date.parse(this.owns.bought.until) > Date.now();
  }

  /** What Apple has for this Apple ID goes to whoever uses the app now. RevenueCat does so unless it is told otherwise. */
  private movesTo(under: string) {
    if (!this.owns || !this.active) return;
    if (this.owns.under !== under) this.server.revenueCat.knows(this.owns.under, null);
    this.owns.under = under;
    this.server.revenueCat.knows(under, this.owns.bought);
  }

  // ---------- what the package says ----------

  private info(): CustomerInfo {
    const { bought = null, under = null } = this.owns ?? {};
    const mine = bought !== null && under === this.id;
    const base = { store: 'APP_STORE', ownershipType: 'PURCHASED', periodType: 'NORMAL', isSandbox: true } as const;
    const from = bought && seconds(bought.boughtAt ?? new Date().toISOString());
    const pro = bought &&
      from && {
        ...base,
        identifier: 'pro',
        isActive: this.active,
        willRenew: this.active,
        latestPurchaseDate: from,
        latestPurchaseDateMillis: Date.parse(from),
        originalPurchaseDate: from,
        originalPurchaseDateMillis: Date.parse(from),
        expirationDate: seconds(bought.until),
        expirationDateMillis: Date.parse(bought.until),
        productIdentifier: bought.product,
        productPlanIdentifier: null,
        unsubscribeDetectedAt: null,
        unsubscribeDetectedAtMillis: null,
        billingIssueDetectedAt: null,
        billingIssueDetectedAtMillis: null,
        verification: 'NOT_REQUESTED',
      };
    return {
      entitlements: {
        all: mine ? { pro } : {},
        active: mine && this.active ? { pro } : {},
        verification: 'NOT_REQUESTED',
      },
      activeSubscriptions: mine && this.active ? [bought.product] : [],
      allPurchasedProductIdentifiers: mine ? [bought.product] : [],
      latestExpirationDate: mine ? seconds(bought.until) : null,
      firstSeen: seconds(new Date().toISOString()),
      originalAppUserId: this.id ?? ANONYMOUS,
      requestDate: seconds(new Date().toISOString()),
      allExpirationDates: mine ? { [bought.product]: seconds(bought.until) } : {},
      allPurchaseDates: mine ? { [bought.product]: from } : {},
      originalApplicationVersion: null,
      originalPurchaseDate: null,
      managementURL: null,
      nonSubscriptionTransactions: [],
      subscriptionsByProductIdentifier: {},
    } as unknown as CustomerInfo;
  }

  private product(plan: Plan, prices: Prices): PurchasesStoreProduct {
    return {
      identifier: PRODUCT[plan],
      title: 'Telic Pro',
      description: 'Telic Pro',
      price: plan === 'yearly' ? 12 : 2,
      priceString: prices[plan],
      pricePerWeek: null,
      pricePerMonth: plan === 'yearly' ? 1 : 2,
      pricePerYear: null,
      pricePerWeekString: null,
      pricePerMonthString: `${prices[plan]}, by the month`,
      pricePerYearString: null,
      currencyCode: 'XTS',
      introPrice: null,
      discounts: [],
      productCategory: 'SUBSCRIPTION',
      productType: 'AUTO_RENEWABLE_SUBSCRIPTION',
      subscriptionPeriod: plan === 'yearly' ? 'P1Y' : 'P1M',
      defaultOption: null,
      subscriptionOptions: null,
      presentedOfferingIdentifier: 'default',
      presentedOfferingContext: null,
      installmentsInfo: null,
    } as unknown as PurchasesStoreProduct;
  }

  private offerings(): PurchasesOfferings {
    const { prices } = this;
    if (!prices) return { all: {}, current: null };
    const pack = (plan: Plan, identifier: string, packageType: string) =>
      ({
        identifier,
        packageType,
        product: this.product(plan, prices),
        offeringIdentifier: 'default',
        presentedOfferingContext: { offeringIdentifier: 'default', placementIdentifier: null, targetingContext: null },
        webCheckoutUrl: null,
      }) as unknown as PurchasesPackage;
    const [annual, monthly] = [pack('yearly', '$rc_annual', 'ANNUAL'), pack('monthly', '$rc_monthly', 'MONTHLY')];
    const none = { lifetime: null, sixMonth: null, threeMonth: null, twoMonth: null, weekly: null, webCheckoutUrl: null };
    const more = { serverDescription: '', metadata: {}, availablePackages: [annual, monthly] };
    const current = { identifier: 'default', annual, monthly, ...more, ...none };
    return { all: { default: current }, current };
  }

  /** Every call to the store goes through here. */
  private async ready() {
    if (this.id === null) throw new Error('Purchases was used before configure');
    if (this.silent) await new Promise<void>((go) => this.unanswered.push(go));
    if (this.offline) throw refusal(this.offline);
  }

  private async buy(product: string) {
    await this.ready();
    const [plan, under] = [planOf(product), this.id ?? ANONYMOUS];
    this.sheets.push(plan);
    await this.whileItIsUp();
    if (this.active) throw refusal('owned');
    if (this.offline) throw refusal(this.offline);
    if (this.next === 'they close it') throw refusal('closed');
    if (this.next === 'the payment fails') throw refusal('failed');
    if (this.next === 'belongs to somebody else') throw refusal('somebody else');
    if (this.next === 'it waits for approval') {
      this.waiting = { plan, under };
      throw refusal('waits');
    }
    this.ids.push(under);
    this.pays(plan, under);
    this.onceItIsPaid();
    // Paid, and the signal went before the receipt was sent. The package says no more than that there is no network.
    if (this.offline) throw refusal(this.offline);
    this.tellsTheApp();
    return { productIdentifier: product, customerInfo: this.info(), transaction: null };
  }

  private async restore() {
    await this.ready();
    const under = this.id ?? ANONYMOUS;
    this.restored += 1;
    this.ids.push(under);
    if (this.active && this.next === 'belongs to somebody else') throw refusal('somebody else');
    this.movesTo(under);
    return this.info();
  }

  /** What `import Purchases from 'react-native-purchases'` gets after a cold start. What the app before it asked for is gone. */
  package(): object {
    this.listeners = [];
    this.id = null;
    const calls: Record<string, unknown> = {
      configure: ({ apiKey, appUserID }: { apiKey: string; appUserID?: string | null }) => {
        if (!apiKey) throw new Error('RevenueCat got no key: EXPO_PUBLIC_REVENUECAT_IOS_KEY');
        this.id = appUserID ?? ANONYMOUS;
      },
      isConfigured: async () => this.id !== null,
      logIn: async (id: string) => {
        await this.ready();
        this.id = id;
        return { customerInfo: this.info(), created: false };
      },
      logOut: async () => {
        await this.ready();
        this.id = ANONYMOUS;
        return this.info();
      },
      getAppUserID: async () => this.id,
      isAnonymous: async () => this.id === ANONYMOUS,
      canMakePayments: async () => this.mayPay,
      getOfferings: async () => {
        await this.ready();
        return this.offerings();
      },
      getProducts: async (ids: string[]) => {
        await this.ready();
        const { prices } = this;
        return prices ? ids.map((id) => this.product(planOf(id), prices)) : [];
      },
      getCustomerInfo: async () => {
        await this.ready();
        return this.info();
      },
      invalidateCustomerInfoCache: async () => undefined,
      purchasePackage: ({ product }: PurchasesPackage) => this.buy(product.identifier),
      purchaseStoreProduct: ({ identifier }: PurchasesStoreProduct) => this.buy(identifier),
      restorePurchases: () => this.restore(),
      syncPurchases: async () => void (await this.restore()),
      syncPurchasesForResult: async () => ({ customerInfo: await this.restore() }),
      addCustomerInfoUpdateListener: (listener: Listener) => void this.listeners.push(listener),
      removeCustomerInfoUpdateListener: (listener: Listener) => {
        const before = this.listeners.length;
        this.listeners = this.listeners.filter((l) => l !== listener);
        return this.listeners.length < before;
      },
      showManageSubscriptions: async () => {
        this.managed += 1;
      },
      presentCodeRedemptionSheet: async () => undefined,
      setLogLevel: async () => undefined,
      setLogHandler: () => undefined,
    };
    // The package's own lists of codes and kinds. This part of it has nothing of React Native in it.
    const lists = jest.requireActual<Record<string, unknown>>('@revenuecat/purchases-typescript-internal');
    const strict = new Proxy(calls, {
      get: (_, name) => {
        const found = calls[String(name)] ?? lists[String(name)];
        if (found === undefined && typeof name === 'string')
          throw new Error(`The pretend store has no Purchases.${name}. See tests/acceptance/paying/app-store.ts`);
        return found;
      },
    });
    return { ...lists, __esModule: true, default: strict };
  }
}
