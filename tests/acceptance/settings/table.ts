import type { BodyOf } from '@/contracts/records';

/**
 * The settings of Release 1, written out from "The full settings table" in docs/specs/settings.md. Which release
 * a key ships in comes from docs/SCHEMA.md, section 10. Choices are the ids that are stored, not the words on the screen.
 * The water goal is stored in ml, so its step in the contract is 1 ml and not the 8 oz of the table.
 *
 * Left out, because they are not settings: facts about you (`me.*`), links, actions, iOS permissions, demo data, and
 * what may be sent (`send.*` and `backup.on`). Each of those last ones is a yes of its own, off until it is given
 * (src/contracts/consent.ts). The spec's table still has some of them on: docs/PRD.md and docs/GUARDRAILS.md, section 6,
 * win.
 */
export type Value = string | number | boolean;
type Values = 'switch' | readonly string[] | { readonly min: number; readonly max: number; readonly step: number };
/** Key, what it can be, what it is on a new install, and 'phone' when it is kept on this phone only. */
type Setting = readonly [key: string, values: Values, fresh: Value, kept?: 'phone'];

const TABLE: readonly Setting[] = [
  ['units.weight', ['lb', 'kg'], 'lb'],
  ['units.distance', ['mi', 'km'], 'mi'],
  ['units.height', ['ft_in', 'cm'], 'ft_in'],
  ['units.water', ['oz', 'ml'], 'oz'],
  ['units.energy', ['kcal', 'kj'], 'kcal'],
  ['units.temp', ['f', 'c'], 'f'],
  ['time.weekStart', ['monday', 'sunday', 'saturday'], 'monday'],
  ['time.clock', ['iphone', '12_hour', '24_hour'], 'iphone'],
  ['look.theme', ['iphone', 'light', 'dark'], 'iphone', 'phone'],
  ['look.simple', 'switch', false],
  ['feel.haptics', ['off', 'light', 'full'], 'full', 'phone'],
  ['feel.sounds', 'switch', true, 'phone'],
  ['a11y.motion', ['iphone', 'reduced'], 'iphone', 'phone'],
  ['a11y.tapHold', 'switch', false],
  ['a11y.patterns', 'switch', false],
  ['a11y.leftHand', 'switch', false, 'phone'],
  ['a11y.speak', 'switch', false],
  ['a11y.bigKeys', 'switch', false, 'phone'],
  ['train.length', ['30_min', '45_min', '60_min', '75_min', '90_min', 'no_limit'], '60_min'],
  ['train.restIdeas', 'switch', true],
  ['train.missed', ['let_it_go', 'move_it'], 'let_it_go'],
  ['train.fixed', 'switch', true],
  ['session.live', 'switch', true, 'phone'],
  ['session.awake', 'switch', true, 'phone'],
  ['session.health', 'switch', true],
  ['session.effort', 'switch', true],
  ['hr.max', ['from_your_age', 'from_your_sessions', 'set_my_own'], 'from_your_age'],
  ['hr.maxOwn', { min: 140, max: 220, step: 1 }, 190],
  ['session.count', 'switch', true],
  ['session.auto', 'switch', true],
  ['sport.*.effort', 'switch', true],
  ['sport.*.health', 'switch', true],
  ['sport.*.holdSound', 'switch', true],
  ['sport.*.sidePause', { min: 0, max: 15, step: 1 }, 5],
  ['lift.effort.ask', 'switch', true],
  ['lift.effort.scale', ['rpe', 'rir'], 'rpe'],
  ['lift.effort.when', ['every_set', 'last_set'], 'every_set'],
  ['lift.effort.half', 'switch', false],
  ['lift.effort.warm', 'switch', false],
  ['lift.rest.auto', 'switch', true],
  ['lift.rest.big', { min: 15, max: 600, step: 15 }, 180],
  ['lift.rest.two', { min: 15, max: 600, step: 15 }, 120],
  ['lift.rest.iso', { min: 15, max: 600, step: 15 }, 90],
  ['lift.rest.warm', { min: 15, max: 600, step: 15 }, 60],
  ['lift.rest.superset', { min: 0, max: 120, step: 15 }, 0],
  ['lift.rest.bump', ['plus_15_s', 'plus_30_s', 'plus_1_min'], 'plus_15_s'],
  ['lift.rest.sound', 'switch', true, 'phone'],
  ['lift.rest.buzz', 'switch', true, 'phone'],
  ['lift.rest.focus', 'switch', true, 'phone'],
  ['lift.log.start', ['last_time', 'empty'], 'last_time'],
  ['lift.plates.show', 'switch', true],
  ['lift.log.max', 'switch', true],
  ['lift.log.formula', ['epley', 'brzycki'], 'epley'],
  ['lift.log.records', 'switch', true],
  ['lift.log.dumbbell', ['each', 'both'], 'each'],
  ['lift.log.body', 'switch', true],
  ['lift.log.warmVolume', 'switch', false],
  ['today.learn', 'switch', true, 'phone'],
  ['today.place', 'switch', true, 'phone'],
  ['today.checkin', ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], 'monday'],
  ['today.first', ['let_today_decide', 'recovery', 'training', 'food'], 'let_today_decide'],
  ['today.card.recovery', 'switch', true],
  ['today.card.food', 'switch', true],
  ['today.card.water', 'switch', true],
  ['food.numbers', ['calories_and_protein', 'calories_and_all_macros', 'protein_only'], 'calories_and_protein'],
  ['food.count', ['eaten', 'left'], 'left'],
  ['food.group', ['meal', 'time'], 'time'],
  ['food.dayEnds', ['midnight', '2_am', '4_am'], 'midnight'],
  ['food.amounts', ['servings', 'grams', 'hands'], 'servings'],
  ['food.health.write', 'switch', true],
  ['food.health.read', 'switch', true],
  ['water.goal', { min: 946, max: 5915, step: 1 }, 2839],
  ['water.other', 'switch', false],
  ['water.health', 'switch', true],
  ['weight.show', ['trend', 'each_day'], 'trend'],
  ['weight.hide', 'switch', false],
  ['sleep.target', { min: 360, max: 600, step: 15 }, 480],
  ['sleep.bed.on', 'switch', false],
  ['sleep.bed.at', { min: 1200, max: 1560, step: 15 }, 1380],
  ['recovery.feel', 'switch', true],
  ['recovery.show', ['word_and_number', 'word_only'], 'word_and_number'],
  ['recovery.source', ['best_available', 'apple_watch', 'fitbit'], 'best_available'],
  ['recovery.baseline', ['30_days', '60_days'], '30_days'],
  ['recovery.naps', 'switch', true],
  ['recovery.sick', 'switch', true],
  ['notif.cap', ['off', '1', '2', '3'], '2'],
  ['notif.winddown', 'switch', true],
  ['notif.weigh', 'switch', false],
  ['notif.water', 'switch', false],
  ['notif.food', 'switch', false],
  ['notif.backup', 'switch', true],
  ['notif.quiet.on', 'switch', true],
  ['notif.quiet.from', { min: 1080, max: 1560, step: 30 }, 1320],
  ['notif.quiet.to', { min: 240, max: 660, step: 30 }, 420],
  ['notif.numbers', 'switch', true],
  ['notif.sound', 'switch', true, 'phone'],
  ['notif.badge', 'switch', false, 'phone'],
  ['notif.summary', 'switch', false],
  ['privacy.lock', 'switch', false, 'phone'],
  ['privacy.switcher', 'switch', false, 'phone'],
  ['privacy.crash', 'switch', false],
  ['privacy.usage', 'switch', false],
  ['backup.cell', 'switch', true],
];

/** Keys of later releases. */
export const LATER = ['today.card.crew', 'notif.crew', 'notif.places'];
/** The same, inside a sport. */
export const LATER_IN_A_SPORT = 'autoPause splits voice show poolUnit grade rope tries score round roundRest bell lifts'.split(
  ' ',
);

/** The page each setting stands on. The first part of its key says which. */
export const PAGES: Readonly<Record<string, string>> = {
  units: 'Units and display',
  time: 'Units and display',
  look: 'Units and display',
  feel: 'Units and display',
  a11y: 'Units and display',
  train: 'Training',
  session: 'Training',
  hr: 'Training',
  sport: 'Training',
  lift: 'Lifting',
  today: 'Today',
  food: 'Food',
  water: 'Food',
  weight: 'Food',
  sleep: 'Recovery',
  recovery: 'Recovery',
  notif: 'Notifications',
  privacy: 'Privacy and data',
  backup: 'Account',
};

type Sports = BodyOf<'sports'>['sports'];
/** Sports of an invented person, the main one first. */
export const doing = (...sports: readonly (readonly [id: string, name: string])[]): Sports =>
  sports.map(([id, name]) => ({ id, name, aim: null, fixedDays: [] }));

export const CLIMBS = ['climb', 'Climbing'] as const;
export const BIKES = ['bike', 'Biking'] as const;
export const LIFTS = ['lift', 'Lifting'] as const;
export const MOBILITY = ['mobility', 'Mobility'] as const;
export const RUNS = ['run', 'Running'] as const;

/** The person of SET-011. */
export const FOUR = doing(CLIMBS, BIKES, LIFTS, MOBILITY);
/** One sport of every shape that has settings of its own, now or later, so that every setting applies to this person. */
export const EVERYTHING = doing(
  CLIMBS,
  BIKES,
  LIFTS,
  MOBILITY,
  RUNS,
  ['swim', 'Swimming'],
  ['row', 'Rowing'],
  ['hike', 'Hiking'],
  ['tennis', 'Tennis'],
  ['soccer', 'Soccer'],
  ['boxing', 'Boxing'],
  ['crossfit', 'CrossFit'],
);

/** Only mobility and its like have timed holds and two sides. */
const TIMED_HOLDS = ['holdSound', 'sidePause'];
const FLOW = ['mobility', 'yoga', 'pilates'];

/** Every setting of Release 1 for somebody who does these sports, with the sport's id in place of the star. */
export const settingsOf = (sports: Sports): Setting[] =>
  TABLE.flatMap((setting) => {
    const [key, ...rest] = setting;
    if (!key.startsWith('sport.*.')) return [setting];
    const name = key.slice('sport.*.'.length);
    return sports
      .filter(({ id }) => !TIMED_HOLDS.includes(name) || FLOW.includes(id))
      .map(({ id }): Setting => [`sport.${id}.${name}`, ...rest]);
  });

/** Everything a setting can be changed to: each other choice, or both limits and one step to either side. */
export function otherValues([key, values, fresh]: Setting): Value[] {
  if (values === 'switch') return [!fresh];
  if (Array.isArray(values)) return (values as readonly string[]).filter((v) => v !== fresh);
  const { min, max, step } = values as Exclude<Values, string | readonly string[]>;
  const at = Number(fresh);
  // One tap on the water goal is 8 oz. In ounces nobody can see a change of 1 ml.
  const tap = key === 'water.goal' ? 237 : step;
  return [...new Set([min, max, at - tap, at + tap])].filter((n) => n !== at && n >= min && n <= max);
}

/** What a setting can never be. */
export function impossibleValues([, values, fresh]: Setting): unknown[] {
  if (values === 'switch') return ['on', 'off', 'true', 1, 0, null, undefined];
  if (Array.isArray(values)) return ['', 'something else', 0, 2, true, null, undefined];
  const { min, max } = values as Exclude<Values, string | readonly string[]>;
  return [min - 1, max + 1, -min - 1, NaN, Infinity, String(fresh), true, null, undefined];
}
