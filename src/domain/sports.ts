/**
 * What each sport is called in Apple Health: the table in docs/specs/sports.md, part B 4. The names are Apple's own, as
 * the HealthKit library spells them. The first type of a sport is the one a session of it is saved as.
 */
const APPLE_TYPES = new Set(
  `americanFootball archery australianFootball badminton baseball basketball bowling boxing climbing cricket crossTraining
  curling cycling dance danceInspiredTraining elliptical equestrianSports fencing fishing functionalStrengthTraining golf
  gymnastics handball hiking hockey hunting lacrosse martialArts mindAndBody mixedMetabolicCardioTraining paddleSports play
  preparationAndRecovery racquetball rowing rugby running sailing skatingSports snowSports soccer softball squash
  stairClimbing surfingSports swimming tableTennis tennis trackAndField traditionalStrengthTraining volleyball walking
  waterFitness waterPolo waterSports wrestling yoga barre coreTraining crossCountrySkiing downhillSkiing flexibility
  highIntensityIntervalTraining jumpRope kickboxing pilates snowboarding stairs stepTraining wheelchairWalkPace
  wheelchairRunPace taiChi mixedCardio handCycling discSports fitnessGaming cardioDance socialDance pickleball cooldown
  swimBikeRun transition underwaterDiving`.split(/\s+/),
);

const INTERVALS = ['highIntensityIntervalTraining', 'crossTraining', 'functionalStrengthTraining'] as const;
const CLASSES = ['crossTraining', 'highIntensityIntervalTraining', 'functionalStrengthTraining'] as const;

/** Only sports that Apple calls something else. `tennis`, `table-tennis` and the like have the same name there. */
const SPORTS: Readonly<Record<string, readonly [string, ...string[]]>> = {
  climb: ['climbing'],
  swim: ['swimming'],
  bike: ['cycling'],
  run: ['running'],
  lift: ['traditionalStrengthTraining', 'functionalStrengthTraining', 'coreTraining'],
  mobility: ['flexibility', 'cooldown', 'preparationAndRecovery'],
  row: ['rowing'],
  walk: ['walking'],
  hike: ['hiking'],
  football: ['americanFootball'],
  ultimate: ['discSports'],
  'muay-thai': ['kickboxing', 'martialArts'],
  bjj: ['martialArts'],
  mma: ['martialArts'],
  judo: ['martialArts'],
  karate: ['martialArts'],
  crossfit: CLASSES,
  hyrox: CLASSES,
  hiit: INTERVALS,
  bootcamp: INTERVALS,
  circuits: INTERVALS,
  dance: ['cardioDance', 'socialDance'],
  ski: ['downhillSkiing'],
  snowboard: ['snowboarding'],
  'xc-ski': ['crossCountrySkiing'],
  skate: ['skatingSports'],
  kayak: ['paddleSports'],
  canoe: ['paddleSports'],
  sup: ['paddleSports'],
  wheelchair: ['wheelchairRunPace', 'wheelchairWalkPace'],
  triathlon: ['swimBikeRun'],
};

/** "Table tennis" and "table-tennis" are both "tableTennis". */
export const appleTypeName = (words: string) =>
  words.charAt(0).toLowerCase() + words.slice(1).replace(/[\s-]+(\w)/g, (_, letter: string) => letter.toUpperCase());

/** Apple's types for a sport, the best one first. A sport Apple does not know, such as one that was typed in, is `other`. */
export function appleTypesOf(sportId: string): readonly [string, ...string[]] {
  const row = Object.hasOwn(SPORTS, sportId) ? SPORTS[sportId] : undefined;
  const same = appleTypeName(sportId);
  return row ?? [APPLE_TYPES.has(same) ? same : 'other'];
}

/** The kind of distance Apple keeps for a type of workout. A type that is not here has none, or only the total. */
const DISTANCES: Readonly<Record<string, string>> = {
  swimming: 'DistanceSwimming',
  cycling: 'DistanceCycling',
  handCycling: 'DistanceCycling',
  running: 'DistanceWalkingRunning',
  walking: 'DistanceWalkingRunning',
  hiking: 'DistanceWalkingRunning',
  rowing: 'DistanceRowing',
  downhillSkiing: 'DistanceDownhillSnowSports',
  snowboarding: 'DistanceDownhillSnowSports',
  crossCountrySkiing: 'DistanceCrossCountrySkiing',
  skatingSports: 'DistanceSkatingSports',
  paddleSports: 'DistancePaddleSports',
  wheelchairRunPace: 'DistanceWheelchair',
  wheelchairWalkPace: 'DistanceWheelchair',
};
export const appleDistanceOf = (type: string): string | null =>
  Object.hasOwn(DISTANCES, type) ? (DISTANCES[type] ?? null) : null;
/** Every kind of distance above, each once. */
export const APPLE_DISTANCES: readonly string[] = [...new Set(Object.values(DISTANCES))];
