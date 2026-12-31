/**
 * Who has paid, played by the test. It stands in for src/state/entitlement.ts, which S7-02 builds and whose names are those
 * of tests/acceptance/paying/phone.ts. The store, the prices and the sheet itself are tested there. Here is only what the
 * coach does with them: when it asks for the sheet, what it hands over, and how often what waited is sent.
 */
type From = 'coach' | 'photo' | 'checkin' | 'settings';
type Pending =
  | { readonly kind: 'message'; readonly text: string }
  | { readonly kind: 'photo'; readonly uri: string }
  | { readonly kind: 'checkin'; readonly week: number };

export class PretendPlan {
  /** Nobody has paid, and no free try is left. A phone starts with everything open. */
  locked = false;
  /** Every time the sheet came up: from where, and what it was given to keep. */
  readonly sheets: { readonly from: From; readonly pending: Pending | null }[] = [];
  /** What waits for the plan. It outlives the app, as in S7-02. */
  pending: Pending | null = null;
  private readonly listeners = new Set<() => void>();

  private changed() {
    this.listeners.forEach((tell) => tell());
  }

  /** Paid, at the sheet or in Settings. Nothing else is done: sending what waited is the coach's work. */
  readonly buys = () => {
    this.locked = false;
    this.changed();
  };

  /** What the app imports. */
  readonly module = {
    entitlementStore: {
      getState: () => ({ pending: this.pending }),
      subscribe: (tell: () => void) => {
        this.listeners.add(tell);
        return () => void this.listeners.delete(tell);
      },
    },
    PAID_PARTS: ['coach.message', 'coach.travelling', 'coach.short_on_time', 'food.photo', 'check_in'],
    isLocked: () => this.locked,
    checkPlan: async () => undefined,
    openSubscribe: async (from: From, pending: Pending | null = null) => {
      this.sheets.push({ from, pending });
      this.pending = pending ?? this.pending;
      this.changed();
    },
    closeSubscribe: () => undefined,
    takePending: () => {
      if (this.locked) return null;
      const taken = this.pending;
      this.pending = null;
      return taken;
    },
  };
}

/** react-native-purchases, which is nothing without an iPhone. Not one of its calls may be needed to talk to the coach. */
export function noStore() {
  // The package's own lists of codes and kinds, which have nothing of React Native in them.
  const lists = jest.requireActual<Record<string, unknown>>('@revenuecat/purchases-typescript-internal');
  const quiet = [
    'configure',
    'setLogLevel',
    'setLogHandler',
    'addCustomerInfoUpdateListener',
    'removeCustomerInfoUpdateListener',
  ];
  const answer = (name: string) =>
    quiet.includes(name) ? () => undefined : () => Promise.reject(new Error('The App Store cannot be reached'));
  return {
    ...lists,
    __esModule: true,
    default: new Proxy({}, { get: (_, name) => lists[String(name)] ?? answer(String(name)) }),
  };
}
