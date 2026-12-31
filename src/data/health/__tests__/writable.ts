/**
 * An Apple Health one can write to, behind the calls Telic makes. As on an iPhone: a kind that was never on Apple's sheet
 * cannot even be looked at, one that was refused can be looked at and not changed, and an app takes out only its own.
 */
export interface Kept {
  readonly uuid: string;
  readonly type: string;
  readonly by: 'Telic' | 'Another app';
  readonly quantity: number;
  /** The one it was saved in. A workout has none: the library takes its totals in kcal and metres. */
  readonly unit?: string;
  readonly start: Date;
  readonly end: Date;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly activity?: number;
  readonly totals?: { readonly distance?: number; readonly energyBurned?: number };
}
type Answer = 'never asked' | 'refused' | 'allowed';
interface Filter {
  readonly metadata?: { readonly withMetadataKey: string; readonly value: unknown };
  readonly date?: { readonly startDate: Date; readonly endDate: Date };
}

export const WORKOUT = 'HKWorkoutTypeIdentifier';
export const quantity = (name: string) => `HKQuantityTypeIdentifier${name}`;

const TELIC = { name: 'Telic', bundleIdentifier: 'app.telic' };
const sourceOf = (s: Kept) => (s.by === 'Telic' ? TELIC : { name: s.by, bundleIdentifier: 'com.another.app' });

function writable() {
  let next = 0;
  const phone = {
    kept: [] as Kept[],
    answers: {} as Record<string, Answer>,
    /** What a type says that is not in `answers`. */
    otherwise: 'allowed' as Answer,
    locked: false,
    /** Reading was turned off too. What an app may save, it always sees of its own. */
    readingOff: false,
    /** The app is closed at this call, so what follows never happens. */
    closesAt: null as 'save' | 'delete' | null,
    writes: 0,
    sheets: 0,
  };
  const answer = (type: string) => phone.answers[type] ?? phone.otherwise;
  /** Whoever may neither read nor save a kind is told that there is nothing, and gets no error. */
  const visible = (type: string) => !(phone.readingOff && answer(type) === 'refused');
  const open = (type: string) => {
    if (phone.locked) throw new Error('Protected health data is inaccessible, 187.5');
    if (answer(type) === 'never asked') throw new Error('Authorization not determined');
  };
  const matching = (type: string, f: Filter = {}) =>
    phone.kept.filter(
      (s) =>
        s.type === type &&
        visible(type) &&
        !(phone.readingOff && s.by !== 'Telic') &&
        (!f.metadata || s.metadata[f.metadata.withMetadataKey] === f.metadata.value) &&
        (!f.date || (s.end >= f.date.startDate && s.start <= f.date.endDate)),
    );
  const mayWrite = (type: string) => {
    open(type);
    if (answer(type) !== 'allowed') throw new Error('Not authorized');
    phone.writes++;
  };
  const closes = (at: 'save' | 'delete') => {
    if (phone.closesAt !== at) return;
    phone.closesAt = null;
    phone.locked = true;
    throw new Error('closed');
  };
  const keep = (s: Omit<Kept, 'uuid' | 'by'>, by: Kept['by'] = 'Telic') => {
    const kept = { ...s, by, uuid: `uuid-${++next}` };
    phone.kept.push(kept);
    return kept;
  };

  const activities: Record<string, string | number> = {
    running: 37,
    37: 'running',
    climbing: 9,
    9: 'climbing',
    traditionalStrengthTraining: 50,
    50: 'traditionalStrengthTraining',
    other: 3000,
    3000: 'other',
  };
  const library = {
    AuthorizationStatus: { notDetermined: 0, sharingDenied: 1, sharingAuthorized: 2 },
    AuthorizationRequestStatus: { unknown: 0, shouldRequest: 1, unnecessary: 2 },
    ComparisonPredicateOperator: { equalTo: 4 },
    WorkoutActivityType: activities,
    CategoryValueSleepAnalysis: {},
    BiologicalSex: {},
    isHealthDataAvailable: () => true,
    currentAppSource: () => TELIC,
    authorizationStatusFor: (type: string) => ({ 'never asked': 0, refused: 1, allowed: 2 })[answer(type)],
    getRequestStatusForAuthorization: async ({ toShare }: { toShare: readonly string[] }) =>
      toShare.some((t) => answer(t) === 'never asked') ? 1 : 2,
    requestAuthorization: async ({ toShare }: { toShare: readonly string[] }) => {
      phone.sheets++;
      for (const t of toShare) if (answer(t) === 'never asked') phone.answers[t] = 'allowed';
      return true;
    },
    queryQuantitySamples: async (type: string, { filter, unit }: { filter?: Filter; unit?: string }) => {
      open(type);
      return matching(type, filter).map((s) => ({
        uuid: s.uuid,
        // In any other unit it is another number.
        quantity: unit === s.unit ? s.quantity : NaN,
        startDate: s.start,
        endDate: s.end,
      }));
    },
    saveQuantitySample: async (
      type: string,
      unit: string,
      amount: number,
      start: Date,
      end: Date,
      metadata: Kept['metadata'] = {},
    ) => {
      mayWrite(type);
      closes('save');
      return { uuid: keep({ type, quantity: amount, unit, start, end, metadata }).uuid };
    },
    deleteObjects: async (type: string, filter: Filter) => {
      mayWrite(type);
      const gone = matching(type, filter).filter((s) => s.by === 'Telic');
      phone.kept = phone.kept.filter((s) => !gone.includes(s));
      closes('delete');
      return gone.length;
    },
    queryWorkoutSamples: async ({ filter }: { filter?: Filter }) => {
      open(WORKOUT);
      return matching(WORKOUT, filter).map((s) => ({
        uuid: s.uuid,
        startDate: s.start,
        endDate: s.end,
        sourceRevision: { source: sourceOf(s) },
        workoutActivityType: s.activity,
        totalDistance: s.totals?.distance === undefined ? undefined : { unit: 'meters', quantity: s.totals.distance },
      }));
    },
    saveWorkoutSample: async (
      activity: number,
      _samples: readonly unknown[],
      start: Date,
      end: Date,
      totals: Kept['totals'],
      metadata: Kept['metadata'] = {},
    ) => {
      mayWrite(WORKOUT);
      closes('save');
      return { uuid: keep({ type: WORKOUT, quantity: 0, start, end, metadata, activity, totals }).uuid };
    },
  };
  return { phone, library, keep };
}

/** One for each test file. `library` stands in for @kingstinct/react-native-healthkit. */
export const { phone, library, keep } = writable();

const UNTOUCHED = { ...phone };
export const emptyPhone = () => Object.assign(phone, UNTOUCHED, { kept: [], answers: {} });
