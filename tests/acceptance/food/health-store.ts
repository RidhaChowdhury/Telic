/**
 * A made-up Apple Health with food in it, behind the calls of @kingstinct/react-native-healthkit. As on an iPhone:
 *
 * - An app writes a food `together`, as one Food correlation that holds calories and macros, or `loose`, as single
 *   samples. The samples inside a correlation are also found by a query for single samples.
 * - A correlation gives its numbers in the units the person prefers, which can be kilojoules. A query for single samples
 *   gives the unit it was asked for.
 * - Somebody who said no to reading looks the same as somebody with no food. While the phone is locked, queries fail.
 */
const TYPES = {
  kcal: 'HKQuantityTypeIdentifierDietaryEnergyConsumed',
  proteinG: 'HKQuantityTypeIdentifierDietaryProtein',
  carbsG: 'HKQuantityTypeIdentifierDietaryCarbohydrates',
  fatG: 'HKQuantityTypeIdentifierDietaryFatTotal',
} as const;
const FOOD = 'HKCorrelationTypeIdentifierFood';
/** How much of the unit is in 1 kcal or 1 g. */
const IN_UNIT: Record<string, number> = { kcal: 1, Cal: 1, kJ: 4.184, g: 1, mg: 1000, oz: 1 / 28.349523125 };

interface Eaten {
  readonly name?: string;
  /** An instant, in UTC. */
  readonly at: string;
  readonly kcal: number;
  readonly proteinG?: number;
  readonly carbsG?: number;
  readonly fatG?: number;
}
interface Source {
  readonly name: string;
  readonly bundleIdentifier: string;
}
interface Sample {
  readonly uuid: string;
  readonly type: string;
  readonly at: Date;
  readonly source: Source;
  readonly name?: string;
  readonly amount: number;
}
interface Filter {
  readonly uuid?: string;
  readonly uuids?: string[];
  readonly date?: { readonly startDate?: Date; readonly endDate?: Date };
  readonly sources?: Source[];
  readonly AND?: Filter[];
  readonly OR?: Filter[];
  readonly NOT?: Filter[];
}
interface Options {
  readonly filter?: Filter;
  readonly limit?: number;
  readonly ascending?: boolean;
  readonly unit?: string;
}

export const PANTRY: Source = { name: 'Pantry Log', bundleIdentifier: 'com.example.pantrylog' };
export const TELIC: Source = { name: 'Telic', bundleIdentifier: 'com.telic.ios' };

function matches(s: Sample, f: Filter = {}): boolean {
  const { uuid, uuids, date, sources, AND = [], OR = [], NOT = [], ...other } = f;
  if (Object.values(other).some((v) => v !== undefined)) throw new Error(`Not made up here: a filter on ${Object.keys(other)}`);
  return (
    (uuid === undefined || s.uuid === uuid) &&
    (uuids === undefined || uuids.includes(s.uuid)) &&
    (!date?.startDate || s.at >= date.startDate) &&
    (!date?.endDate || s.at <= date.endDate) &&
    (sources === undefined || sources.some((x) => x.bundleIdentifier === s.source.bundleIdentifier)) &&
    AND.every((x) => matches(s, x)) &&
    (OR.length === 0 || OR.some((x) => matches(s, x))) &&
    !NOT.some((x) => matches(s, x))
  );
}

export function healthStore() {
  const samples: Sample[] = [];
  const correlations: (Sample & { readonly inside: readonly Sample[] })[] = [];
  let energyUnit = 'kcal';
  let state: 'open' | 'refused' | 'locked' = 'open';
  let made = 0;
  const uuid = () => `00000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`;

  const shared = (s: Sample) => ({
    uuid: s.uuid,
    startDate: s.at,
    endDate: s.at,
    sourceRevision: { source: { ...s.source, toJSON: () => JSON.stringify(s.source) }, operatingSystemVersion: '27.1.0' },
    metadata: s.name === undefined ? {} : { HKFoodType: s.name },
  });
  const quantity = (s: Sample, asked?: string) => {
    const unit = asked ?? (s.type === TYPES.kcal ? energyUnit : 'g');
    const times = IN_UNIT[unit];
    if (times === undefined) throw new Error(`Not made up here: the unit ${unit}`);
    return { ...shared(s), quantityType: s.type, quantity: s.amount * times, unit };
  };
  const pick = <T extends Sample>(list: readonly T[], { filter, limit = 0, ascending = false }: Options): T[] => {
    if (state === 'locked') throw new Error('Protected health data is inaccessible');
    if (state === 'refused') return [];
    const found = list.filter((s) => matches(s, filter)).sort((a, b) => (ascending ? 1 : -1) * (a.at.getTime() - b.at.getTime()));
    return limit > 0 ? found.slice(0, limit) : found;
  };
  const queryQuantitySamples = async (type: string, options: Options = {}) =>
    pick(
      samples.filter((s) => s.type === type),
      options,
    ).map((s) => quantity(s, options.unit));
  const queryCorrelationSamples = async (type: string, options: Options = {}) =>
    pick(type === FOOD ? correlations : [], options).map((c) => ({
      ...shared(c),
      correlationType: FOOD,
      objects: c.inside.map((s) => quantity(s)),
    }));

  const answers: Record<string, unknown> = {
    __esModule: true,
    default: undefined,
    then: undefined,
    CategoryValueSleepAnalysis: {},
    BiologicalSex: {},
    WorkoutActivityType: {},
    isHealthDataAvailable: () => true,
    isHealthDataAvailableAsync: async () => true,
    requestAuthorization: async () => true,
    currentAppSource: () => TELIC,
    queryQuantitySamples,
    queryQuantitySamplesWithAnchor: async (type: string, options?: Options) => ({
      samples: await queryQuantitySamples(type, options),
      deletedSamples: [],
      newAnchor: 'made-up',
    }),
    queryCorrelationSamples,
    queryCorrelationSamplesWithAnchor: async (type: string, options?: Options) => ({
      correlations: await queryCorrelationSamples(type, options),
      deletedSamples: [],
      newAnchor: 'made-up',
    }),
  };

  return {
    /** Another app, or Telic itself, writes a food. */
    write(source: Source, how: 'together' | 'loose', { name, at, ...numbers }: Eaten) {
      const base = { at: new Date(at), source, ...(name === undefined ? {} : { name }) };
      const inside = (Object.keys(TYPES) as (keyof typeof TYPES)[]).flatMap((part) => {
        const amount = numbers[part];
        return amount === undefined ? [] : [{ ...base, uuid: uuid(), type: TYPES[part], amount }];
      });
      samples.push(...inside);
      if (how === 'together') correlations.push({ ...base, uuid: uuid(), type: FOOD, amount: 0, inside });
    },
    prefersKilojoules() {
      energyUnit = 'kJ';
    },
    refuses() {
      state = 'refused';
    },
    isLocked() {
      state = 'locked';
    },
    /** What `import ... from '@kingstinct/react-native-healthkit'` gets. */
    library: new Proxy(answers, {
      get: (known, call) => {
        if (typeof call !== 'string' || call in known) return Reflect.get(known, call) as unknown;
        return () => {
          throw new Error(`Not made up here: ${call}. Foods are read with queryCorrelationSamples and queryQuantitySamples`);
        };
      },
    }),
  };
}
