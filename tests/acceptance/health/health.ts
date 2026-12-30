/**
 * A made-up Apple Health behind the calls of @kingstinct/react-native-healthkit 16.2. As on an iPhone:
 *
 * - A type the person turned off gives nothing, and no error. Nobody can tell it from a type without data.
 * - The heart rate of a workout is not on the workout itself. It comes from `getStatistic`, or from a query for heart rate.
 * - `totalDistance` is always in meters and `totalEnergyBurned` in kcal. Everything else comes in the unit that was asked
 *   for, or else in the unit the person prefers. This person prefers miles and kilojoules.
 * - Sums by day also have an entry for a day without data. That entry has no sum.
 */
type Quantity = 'heartRate' | 'activeEnergy' | 'hrv' | 'restingHeartRate' | 'steps' | 'bodyMass' | Distance;
type Distance = 'distanceWalkingRunning' | 'distanceCycling' | 'distanceSwimming' | 'distanceRowing';
export type HealthType = Quantity | 'sleep' | 'workouts';

const HK: Record<HealthType, string> = {
  heartRate: 'HKQuantityTypeIdentifierHeartRate',
  activeEnergy: 'HKQuantityTypeIdentifierActiveEnergyBurned',
  hrv: 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  restingHeartRate: 'HKQuantityTypeIdentifierRestingHeartRate',
  steps: 'HKQuantityTypeIdentifierStepCount',
  bodyMass: 'HKQuantityTypeIdentifierBodyMass',
  distanceWalkingRunning: 'HKQuantityTypeIdentifierDistanceWalkingRunning',
  distanceCycling: 'HKQuantityTypeIdentifierDistanceCycling',
  distanceSwimming: 'HKQuantityTypeIdentifierDistanceSwimming',
  distanceRowing: 'HKQuantityTypeIdentifierDistanceRowing',
  sleep: 'HKCategoryTypeIdentifierSleepAnalysis',
  workouts: 'HKWorkoutTypeIdentifier',
};
/** Apple's own name of the type, for what the app asks for. */
export const appleName = (type: HealthType) => HK[type];

/** Apple's workout types by number, with the names the library gives them. 81 does not exist there. */
const NAMES =
  'americanFootball archery australianFootball badminton baseball basketball bowling boxing climbing cricket crossTraining curling cycling dance danceInspiredTraining elliptical equestrianSports fencing fishing functionalStrengthTraining golf gymnastics handball hiking hockey hunting lacrosse martialArts mindAndBody mixedMetabolicCardioTraining paddleSports play preparationAndRecovery racquetball rowing rugby running sailing skatingSports snowSports soccer softball squash stairClimbing surfingSports swimming tableTennis tennis trackAndField traditionalStrengthTraining volleyball walking waterFitness waterPolo waterSports wrestling yoga barre coreTraining crossCountrySkiing downhillSkiing flexibility highIntensityIntervalTraining jumpRope kickboxing pilates snowboarding stairs stepTraining wheelchairWalkPace wheelchairRunPace taiChi mixedCardio handCycling discSports fitnessGaming cardioDance socialDance pickleball cooldown';
const NUMBERS: Record<string, number> = {
  ...Object.fromEntries(NAMES.split(' ').map((name, i) => [name, i + 1])),
  swimBikeRun: 82,
  transition: 83,
  underwaterDiving: 84,
  other: 3000,
};
export const EVERY_WORKOUT_TYPE = Object.keys(NUMBERS);
/** Works in both directions, as an enum does. */
const WorkoutActivityType: Record<string, string | number> = {
  ...NUMBERS,
  ...Object.fromEntries(Object.entries(NUMBERS).map(([name, n]) => [n, name])),
};
const CategoryValueSleepAnalysis = {
  inBed: 0,
  asleepUnspecified: 1,
  asleep: 1,
  awake: 2,
  asleepCore: 3,
  asleepDeep: 4,
  asleepREM: 5,
};

/** How much of a unit is in what is kept here: km, kcal, beats a minute, ms, kg and steps. */
const IN_UNIT: Record<string, number> = {
  km: 1,
  m: 1000,
  mi: 1 / 1.609344,
  yd: 1000 / 0.9144,
  kcal: 1,
  Cal: 1,
  kJ: 4.184,
  'count/min': 1,
  'count/s': 1 / 60,
  ms: 1,
  s: 1 / 1000,
  kg: 1,
  g: 1000,
  lb: 1 / 0.45359237,
  count: 1,
};
const preferred = (type: string) =>
  type.includes('Distance')
    ? 'mi'
    : type === HK.activeEnergy
      ? 'kJ'
      : type === HK.hrv
        ? 'ms'
        : type === HK.bodyMass
          ? 'lb'
          : type === HK.heartRate || type === HK.restingHeartRate
            ? 'count/min'
            : 'count';
const inUnit = (type: string, amount: number, asked?: string) => {
  const unit = asked ?? preferred(type);
  const times = IN_UNIT[unit];
  if (times === undefined) throw new Error(`Not made up here: the unit ${unit}`);
  return { unit, quantity: amount * times };
};

interface Sample {
  readonly uuid: string;
  readonly type: string;
  readonly start: Date;
  readonly end: Date;
  readonly amount: number;
  readonly source: string;
  /** The workout it was recorded in. */
  readonly workout?: string;
}
interface Filter {
  readonly uuid?: string;
  readonly uuids?: readonly string[];
  readonly date?: {
    readonly startDate?: Date;
    readonly endDate?: Date;
    readonly strictStartDate?: boolean;
    readonly strictEndDate?: boolean;
  };
  readonly workout?: { readonly uuid: string };
  readonly AND?: readonly Filter[];
  readonly OR?: readonly Filter[];
  readonly NOT?: readonly Filter[];
}
interface Options {
  readonly filter?: Filter;
  readonly limit?: number;
  readonly ascending?: boolean;
  readonly unit?: string;
}

function matches(s: Sample, f: Filter = {}): boolean {
  const { uuid, uuids, date, workout, AND = [], OR = [], NOT = [], ...other } = f;
  if (Object.values(other).some((v) => v !== undefined)) throw new Error(`Not made up here: a filter on ${Object.keys(other)}`);
  return (
    (uuid === undefined || s.uuid === uuid) &&
    (uuids === undefined || uuids.includes(s.uuid)) &&
    (!workout || s.workout === workout.uuid) &&
    (!date?.startDate || (date.strictStartDate ? s.start : s.end) >= date.startDate) &&
    (!date?.endDate || (date.strictEndDate ? s.end : s.start) <= date.endDate) &&
    AND.every((x) => matches(s, x)) &&
    (OR.length === 0 || OR.some((x) => matches(s, x))) &&
    !NOT.some((x) => matches(s, x))
  );
}

/** A workout that a Watch or another app saved. Leave out what it did not record. */
export interface Recorded {
  readonly type: string;
  /** Instants, in UTC. */
  readonly start: string;
  readonly end: string;
  readonly kcal?: number;
  readonly km?: number;
  readonly distance?: Distance;
  /** Beats a minute, spread evenly over the workout. */
  readonly heartRate?: readonly number[];
  readonly source?: string;
}

export function appleHealth() {
  const samples: Sample[] = [];
  const workouts: (Sample & { readonly name: string })[] = [];
  let allowed: ReadonlySet<string> | null = null;
  const broken = new Set<string>();
  const asked = new Set<string>();
  let made = 0;
  const uuid = () => `00000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`;

  const mayRead = (type: string) => {
    if (broken.has(type)) throw new Error('Protected health data is inaccessible');
    return allowed === null || allowed.has(type);
  };
  const pick = <T extends Sample>(
    list: readonly T[],
    type: string,
    { filter, limit = 0, ascending = false }: Options = {},
  ): T[] => {
    if (!mayRead(type)) return [];
    const found = list
      .filter((s) => s.type === type && matches(s, filter))
      .sort((a, b) => (ascending ? 1 : -1) * (a.start.getTime() - b.start.getTime()));
    return limit > 0 ? found.slice(0, limit) : found;
  };
  const shared = (s: Sample) => ({
    uuid: s.uuid,
    startDate: s.start,
    endDate: s.end,
    sourceRevision: { source: { name: s.source, bundleIdentifier: `com.example.${s.source.replace(/\W/g, '').toLowerCase()}` } },
    metadata: {},
  });
  const statistics = (type: string, found: readonly Sample[], unit?: string) => {
    const amounts = found.map((s) => s.amount);
    const sum = amounts.reduce((a, b) => a + b, 0);
    if (amounts.length === 0) return { sources: [] };
    const adds = /Distance|Energy|StepCount/.test(type);
    return adds
      ? { sources: [], sumQuantity: inUnit(type, sum, unit) }
      : {
          sources: [],
          averageQuantity: inUnit(type, sum / amounts.length, unit),
          minimumQuantity: inUnit(type, Math.min(...amounts), unit),
          maximumQuantity: inUnit(type, Math.max(...amounts), unit),
        };
  };
  const workoutSample = (w: (typeof workouts)[number]) => {
    const inside = (type: string) => samples.filter((s) => s.workout === w.uuid && s.type === type);
    const total = (types: readonly string[]) => types.flatMap(inside).reduce<number | null>((a, s) => (a ?? 0) + s.amount, null);
    const kcal = total([HK.activeEnergy]);
    // The old field knows only these. Rowing and the other new ones are in the statistics alone.
    const km = total([HK.distanceWalkingRunning, HK.distanceCycling, HK.distanceSwimming]);
    const getStatistic = async (type: string, unit?: string) =>
      mayRead(type) && inside(type).length > 0 ? statistics(type, inside(type), unit) : undefined;
    return {
      ...shared(w),
      workoutActivityType: NUMBERS[w.name],
      duration: { unit: 's', quantity: (w.end.getTime() - w.start.getTime()) / 1000 },
      ...(kcal === null ? {} : { totalEnergyBurned: { unit: 'kcal', quantity: kcal } }),
      ...(km === null ? {} : { totalDistance: { unit: 'meters', quantity: km * 1000 } }),
      getStatistic,
      getAllStatistics: async () => {
        const types = [...new Set(samples.filter((s) => s.workout === w.uuid).map((s) => s.type))].filter(mayRead);
        return Object.fromEntries(types.map((type) => [type, statistics(type, inside(type))]));
      },
    };
  };

  const queryQuantitySamples = async (type: string, options?: Options) =>
    pick(samples, type, options).map((s) => ({ ...shared(s), quantityType: type, ...inUnit(type, s.amount, options?.unit) }));
  const queryCategorySamples = async (type: string, options?: Options) =>
    pick(samples, type, options).map((s) => ({ ...shared(s), categoryType: type, value: s.amount }));
  const queryWorkoutSamples = async (options?: Options) => pick(workouts, HK.workouts, options).map(workoutSample);
  const anchored = { deletedSamples: [], newAnchor: 'made-up' };

  const answers: Record<string, unknown> = {
    __esModule: true,
    default: undefined,
    then: undefined,
    WorkoutActivityType,
    CategoryValueSleepAnalysis,
    BiologicalSex: { notSet: 0, female: 1, male: 2, other: 3 },
    isHealthDataAvailable: () => true,
    isHealthDataAvailableAsync: async () => true,
    requestAuthorization: async ({ toRead = [] }: { toRead?: readonly string[] }) => {
      toRead.forEach((type) => asked.add(type));
      return true;
    },
    getBiologicalSexAsync: async () => 0,
    getDateOfBirthAsync: async () => undefined,
    queryQuantitySamples,
    queryQuantitySamplesWithAnchor: async (type: string, options?: Options) => ({
      ...anchored,
      samples: await queryQuantitySamples(type, options),
    }),
    queryCategorySamples,
    queryCategorySamplesWithAnchor: async (type: string, options?: Options) => ({
      ...anchored,
      samples: await queryCategorySamples(type, options),
    }),
    queryCorrelationSamples: async () => [],
    queryWorkoutSamples,
    queryWorkoutSamplesWithAnchor: async (options?: Options) => ({ ...anchored, workouts: await queryWorkoutSamples(options) }),
    queryStatisticsForQuantity: async (type: string, _wanted: readonly string[], options?: Options) =>
      statistics(type, pick(samples, type, options), options?.unit),
    queryStatisticsCollectionForQuantity: async (
      type: string,
      _wanted: readonly string[],
      anchor: Date,
      every: { readonly day?: number },
      options?: Options,
    ) => {
      if (every.day !== 1) throw new Error('Not made up here: sums over anything but a day');
      const found = pick(samples, type, options);
      const last = options?.filter?.date?.endDate ?? anchor;
      const days = [];
      for (let from = new Date(options?.filter?.date?.startDate ?? anchor); from <= last;) {
        const to = new Date(from);
        to.setDate(to.getDate() + 1);
        const start = from;
        days.push({
          ...statistics(
            type,
            found.filter((s) => s.start >= start && s.start < to),
            options?.unit,
          ),
          startDate: start,
          endDate: to,
        });
        from = to;
      }
      return days;
    },
  };

  return {
    workout({ type, start, end, kcal, km, distance = 'distanceWalkingRunning', heartRate = [], source = 'Watch' }: Recorded) {
      const id = uuid();
      const from = new Date(start);
      const to = new Date(end);
      const base = { start: from, end: to, source };
      if (!(type in NUMBERS)) throw new Error(`Apple has no workout type ${type}`);
      workouts.push({ ...base, uuid: id, type: HK.workouts, amount: 0, name: type });
      if (kcal !== undefined) samples.push({ ...base, uuid: uuid(), type: HK.activeEnergy, amount: kcal, workout: id });
      if (km !== undefined) samples.push({ ...base, uuid: uuid(), type: HK[distance], amount: km, workout: id });
      const step = (to.getTime() - from.getTime()) / Math.max(1, heartRate.length);
      heartRate.forEach((amount, i) => {
        const at = new Date(from.getTime() + (i + 0.5) * step);
        samples.push({ uuid: uuid(), type: HK.heartRate, start: at, end: at, amount, source, workout: id });
      });
    },
    /** One reading outside of any workout, in beats a minute, ms, kg or steps. */
    reading(type: Exclude<Quantity, Distance | 'activeEnergy'>, at: string, amount: number) {
      samples.push({ uuid: uuid(), type: HK[type], start: new Date(at), end: new Date(at), amount, source: 'Watch' });
    },
    asleep(start: string, end: string) {
      const value = CategoryValueSleepAnalysis.asleepCore;
      samples.push({ uuid: uuid(), type: HK.sleep, start: new Date(start), end: new Date(end), amount: value, source: 'Watch' });
    },
    /** What the person turned on in Apple's sheet. Everything else is off. */
    allowOnly(...types: readonly HealthType[]) {
      allowed = new Set(types.map((type) => HK[type]));
    },
    /** Every query for this type fails, as it does while the phone is locked. */
    cannotRead(type: HealthType) {
      broken.add(HK[type]);
    },
    /** The types the app asked to read. */
    asked,
    /** What `import ... from '@kingstinct/react-native-healthkit'` gets. */
    library: new Proxy(answers, {
      get: (known, call) => {
        if (typeof call !== 'string' || call in known) return Reflect.get(known, call) as unknown;
        return () => {
          throw new Error(`Not made up here: ${call}`);
        };
      },
    }),
  };
}
export type AppleHealth = ReturnType<typeof appleHealth>;

/** Loads a part of the app on a phone with this Apple Health. */
export function onThisPhone<T>(health: AppleHealth, load: () => T): T {
  jest.resetModules();
  jest.doMock('@kingstinct/react-native-healthkit', () => health.library);
  return load();
}
