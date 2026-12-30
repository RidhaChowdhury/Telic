import type { Release } from './common';

/**
 * Every switch, choice and number in Settings, made from the settings lane's list (settings/SPEC.md).
 *
 * Each changed setting is one `setting` record whose id is the key. So "What you changed" is simply
 * the records that exist, each key has its own edit time, and a missing key means the default. A value
 * equal to its default is deleted, not stored. `sport.*.tries` is stored per sport: "sport.climb.tries".
 * Choices are stored as the ids below, never as the label. Clock values are minutes after midnight and
 * may pass 1440.
 *
 * Not here on purpose: body facts (profile), the coach page (coach_prefs, one record), what may be
 * sent (consent.ts), bars and plates (lifting now, gym later).
 */
type Def =
  | { readonly type: 'bool'; readonly default: boolean }
  | { readonly type: 'choice'; readonly options: readonly string[]; readonly default: string }
  | { readonly type: 'number'; readonly min: number; readonly max: number; readonly step: number; readonly default: number; readonly unit: string };

export type SettingDef = Def & {
  readonly area: string;
  readonly release: Release;
  /** phone = kept on this phone, never backed up. sport = one value per sport. */
  readonly scope: 'person' | 'phone' | 'sport';
  readonly shapes?: readonly string[];
  readonly defaultFor?: Readonly<Record<string, boolean | string | number>>;
};

export const SETTINGS = {
  'units.weight': { area: 'display', type: 'choice', options: ['lb', 'kg'], default: 'lb', scope: 'person', release: 'R1' },
  'units.distance': { area: 'display', type: 'choice', options: ['mi', 'km'], default: 'mi', scope: 'person', release: 'R1' },
  'units.height': { area: 'display', type: 'choice', options: ['ft_in', 'cm'], default: 'ft_in', scope: 'person', release: 'R1' },
  'units.water': { area: 'display', type: 'choice', options: ['oz', 'ml'], default: 'oz', scope: 'person', release: 'R1' },
  'units.energy': { area: 'display', type: 'choice', options: ['kcal', 'kj'], default: 'kcal', scope: 'person', release: 'R1' },
  'units.temp': { area: 'display', type: 'choice', options: ['f', 'c'], default: 'f', scope: 'person', release: 'R1' },
  'time.weekStart': { area: 'display', type: 'choice', options: ['monday', 'sunday', 'saturday'], default: 'monday', scope: 'person', release: 'R1' },
  'time.clock': { area: 'display', type: 'choice', options: ['iphone', '12_hour', '24_hour'], default: 'iphone', scope: 'person', release: 'R1' },
  'look.theme': { area: 'display', type: 'choice', options: ['iphone', 'light', 'dark'], default: 'iphone', scope: 'phone', release: 'R1' },
  'look.simple': { area: 'display', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'feel.haptics': { area: 'display', type: 'choice', options: ['off', 'light', 'full'], default: 'full', scope: 'phone', release: 'R1' },
  'feel.sounds': { area: 'display', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'a11y.motion': { area: 'display', type: 'choice', options: ['iphone', 'reduced'], default: 'iphone', scope: 'phone', release: 'R1' },
  'a11y.tapHold': { area: 'display', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'a11y.patterns': { area: 'display', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'a11y.leftHand': { area: 'display', type: 'bool', default: false, scope: 'phone', release: 'R1' },
  'a11y.speak': { area: 'display', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'a11y.bigKeys': { area: 'display', type: 'bool', default: false, scope: 'phone', release: 'R1' },
  'train.length': { area: 'training', type: 'choice', options: ['30_min', '45_min', '60_min', '75_min', '90_min', 'no_limit'], default: '60_min', scope: 'person', release: 'R1' },
  'train.restIdeas': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'train.missed': { area: 'training', type: 'choice', options: ['let_it_go', 'move_it'], default: 'let_it_go', scope: 'person', release: 'R1' },
  'train.fixed': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'session.live': { area: 'training', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'session.awake': { area: 'training', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'session.health': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'session.effort': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'hr.max': { area: 'training', type: 'choice', options: ['from_your_age', 'from_your_sessions', 'set_my_own'], default: 'from_your_age', scope: 'person', release: 'R1' },
  'hr.maxOwn': { area: 'training', type: 'number', min: 140, max: 220, step: 1, default: 190, unit: 'bpm', scope: 'person', release: 'R1' },
  'session.count': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'session.auto': { area: 'training', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'sport.*.effort': { area: 'training', type: 'bool', default: true, scope: 'sport', release: 'R1' },
  'sport.*.health': { area: 'training', type: 'bool', default: true, scope: 'sport', release: 'R1' },
  'sport.*.autoPause': { area: 'training', type: 'bool', default: true, defaultFor: { run: true, ride: true, foot: false }, scope: 'sport', shapes: ['run', 'ride', 'foot'], release: 'R1.2' },
  'sport.*.splits': { area: 'training', type: 'bool', default: true, defaultFor: { run: true, ride: true, row: true, foot: false }, scope: 'sport', shapes: ['run', 'ride', 'row', 'foot'], release: 'R1.2' },
  'sport.*.voice': { area: 'training', type: 'bool', default: false, scope: 'sport', shapes: ['run', 'ride', 'row', 'foot'], release: 'R1.2' },
  'sport.*.show': { area: 'training', type: 'choice', options: ['pace', 'speed', 'heart_rate'], default: 'pace', defaultFor: { run: 'pace', ride: 'speed', foot: 'pace', row: 'pace' }, scope: 'sport', shapes: ['run', 'ride', 'foot', 'row'], release: 'R1.2' },
  'sport.*.poolUnit': { area: 'training', type: 'choice', options: ['yd', 'm'], default: 'yd', scope: 'sport', shapes: ['swim'], release: 'R1.1' },
  'sport.*.grade': { area: 'training', type: 'choice', options: ['v_scale', 'font'], default: 'v_scale', scope: 'sport', shapes: ['climb'], release: 'R1.1' },
  'sport.*.rope': { area: 'training', type: 'choice', options: ['yds', 'french'], default: 'yds', scope: 'sport', shapes: ['climb'], release: 'R1.1' },
  'sport.*.tries': { area: 'training', type: 'bool', default: true, scope: 'sport', shapes: ['climb'], release: 'R1.1' },
  'sport.*.holdSound': { area: 'training', type: 'bool', default: true, scope: 'sport', shapes: ['flow'], release: 'R1' },
  'sport.*.sidePause': { area: 'training', type: 'number', min: 0, max: 15, step: 1, default: 5, unit: 'sec', scope: 'sport', shapes: ['flow'], release: 'R1' },
  'sport.*.score': { area: 'training', type: 'bool', default: false, scope: 'sport', shapes: ['court', 'field'], release: 'R1.1' },
  'sport.*.round': { area: 'training', type: 'number', min: 60, max: 600, step: 30, default: 180, unit: 'sec', scope: 'sport', shapes: ['rounds'], release: 'R1.1' },
  'sport.*.roundRest': { area: 'training', type: 'number', min: 15, max: 300, step: 15, default: 60, unit: 'sec', scope: 'sport', shapes: ['rounds'], release: 'R1.1' },
  'sport.*.bell': { area: 'training', type: 'bool', default: true, scope: 'sport', shapes: ['rounds'], release: 'R1.1' },
  'sport.*.lifts': { area: 'training', type: 'bool', default: false, scope: 'sport', shapes: ['mixed'], release: 'R1.1' },
  'lift.effort.ask': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.effort.scale': { area: 'lifting', type: 'choice', options: ['rpe', 'rir'], default: 'rpe', scope: 'person', release: 'R1' },
  'lift.effort.when': { area: 'lifting', type: 'choice', options: ['every_set', 'last_set'], default: 'every_set', scope: 'person', release: 'R1' },
  'lift.effort.half': { area: 'lifting', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'lift.effort.warm': { area: 'lifting', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'lift.rest.auto': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.rest.big': { area: 'lifting', type: 'number', min: 15, max: 600, step: 15, default: 180, unit: 'sec', scope: 'person', release: 'R1' },
  'lift.rest.two': { area: 'lifting', type: 'number', min: 15, max: 600, step: 15, default: 120, unit: 'sec', scope: 'person', release: 'R1' },
  'lift.rest.iso': { area: 'lifting', type: 'number', min: 15, max: 600, step: 15, default: 90, unit: 'sec', scope: 'person', release: 'R1' },
  'lift.rest.warm': { area: 'lifting', type: 'number', min: 15, max: 600, step: 15, default: 60, unit: 'sec', scope: 'person', release: 'R1' },
  'lift.rest.superset': { area: 'lifting', type: 'number', min: 0, max: 120, step: 15, default: 0, unit: 'sec', scope: 'person', release: 'R1' },
  'lift.rest.bump': { area: 'lifting', type: 'choice', options: ['plus_15_s', 'plus_30_s', 'plus_1_min'], default: 'plus_15_s', scope: 'person', release: 'R1' },
  'lift.rest.sound': { area: 'lifting', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'lift.rest.buzz': { area: 'lifting', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'lift.rest.focus': { area: 'lifting', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'lift.log.start': { area: 'lifting', type: 'choice', options: ['last_time', 'empty'], default: 'last_time', scope: 'person', release: 'R1' },
  'lift.plates.show': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.log.max': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.log.formula': { area: 'lifting', type: 'choice', options: ['epley', 'brzycki'], default: 'epley', scope: 'person', release: 'R1' },
  'lift.log.records': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.log.dumbbell': { area: 'lifting', type: 'choice', options: ['each', 'both'], default: 'each', scope: 'person', release: 'R1' },
  'lift.log.body': { area: 'lifting', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'lift.log.warmVolume': { area: 'lifting', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'today.learn': { area: 'today', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'today.place': { area: 'today', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'today.checkin': { area: 'today', type: 'choice', options: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], default: 'monday', scope: 'person', release: 'R1' },
  'today.first': { area: 'today', type: 'choice', options: ['let_today_decide', 'recovery', 'training', 'food'], default: 'let_today_decide', scope: 'person', release: 'R1' },
  'today.card.recovery': { area: 'today', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'today.card.food': { area: 'today', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'today.card.water': { area: 'today', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'today.card.crew': { area: 'today', type: 'bool', default: true, scope: 'person', release: 'R1.1' },
  'food.numbers': { area: 'food', type: 'choice', options: ['calories_and_protein', 'calories_and_all_macros', 'protein_only'], default: 'calories_and_protein', scope: 'person', release: 'R1' },
  'food.count': { area: 'food', type: 'choice', options: ['eaten', 'left'], default: 'left', scope: 'person', release: 'R1' },
  'food.group': { area: 'food', type: 'choice', options: ['meal', 'time'], default: 'time', scope: 'person', release: 'R1' },
  'food.dayEnds': { area: 'food', type: 'choice', options: ['midnight', '2_am', '4_am'], default: 'midnight', scope: 'person', release: 'R1' },
  'food.amounts': { area: 'food', type: 'choice', options: ['servings', 'grams', 'hands'], default: 'servings', scope: 'person', release: 'R1' },
  'food.health.write': { area: 'food', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'food.health.read': { area: 'food', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'water.goal': { area: 'food', type: 'number', min: 946, max: 5915, step: 1, default: 2839, unit: 'ml', scope: 'person', release: 'R1' },
  'water.other': { area: 'food', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'water.health': { area: 'food', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'weight.show': { area: 'food', type: 'choice', options: ['trend', 'each_day'], default: 'trend', scope: 'person', release: 'R1' },
  'weight.hide': { area: 'food', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'sleep.target': { area: 'recovery', type: 'number', min: 360, max: 600, step: 15, default: 480, unit: 'min', scope: 'person', release: 'R1' },
  'sleep.bed.on': { area: 'recovery', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'sleep.bed.at': { area: 'recovery', type: 'number', min: 1200, max: 1560, step: 15, default: 1380, unit: 'clock-min', scope: 'person', release: 'R1' },
  'recovery.feel': { area: 'recovery', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'recovery.show': { area: 'recovery', type: 'choice', options: ['word_and_number', 'word_only'], default: 'word_and_number', scope: 'person', release: 'R1' },
  'recovery.source': { area: 'recovery', type: 'choice', options: ['best_available', 'apple_watch', 'fitbit'], default: 'best_available', scope: 'person', release: 'R1' },
  'recovery.baseline': { area: 'recovery', type: 'choice', options: ['30_days', '60_days'], default: '30_days', scope: 'person', release: 'R1' },
  'recovery.naps': { area: 'recovery', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'recovery.sick': { area: 'recovery', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'notif.cap': { area: 'notifications', type: 'choice', options: ['off', '1', '2', '3'], default: '2', scope: 'person', release: 'R1' },
  'notif.winddown': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'notif.crew': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'R1.1' },
  'notif.weigh': { area: 'notifications', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'notif.water': { area: 'notifications', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'notif.food': { area: 'notifications', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'notif.places': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'LATER' },
  'notif.backup': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'notif.quiet.on': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'notif.quiet.from': { area: 'notifications', type: 'number', min: 1080, max: 1560, step: 30, default: 1320, unit: 'clock-min', scope: 'person', release: 'R1' },
  'notif.quiet.to': { area: 'notifications', type: 'number', min: 240, max: 660, step: 30, default: 420, unit: 'clock-min', scope: 'person', release: 'R1' },
  'notif.numbers': { area: 'notifications', type: 'bool', default: true, scope: 'person', release: 'R1' },
  'notif.sound': { area: 'notifications', type: 'bool', default: true, scope: 'phone', release: 'R1' },
  'notif.badge': { area: 'notifications', type: 'bool', default: false, scope: 'phone', release: 'R1' },
  'notif.summary': { area: 'notifications', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'privacy.lock': { area: 'privacy', type: 'bool', default: false, scope: 'phone', release: 'R1' },
  'privacy.switcher': { area: 'privacy', type: 'bool', default: false, scope: 'phone', release: 'R1' },
  'privacy.crash': { area: 'privacy', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'privacy.usage': { area: 'privacy', type: 'bool', default: false, scope: 'person', release: 'R1' },
  'backup.cell': { area: 'account', type: 'bool', default: true, scope: 'person', release: 'R1' },
} as const satisfies Record<string, SettingDef>;

export type SettingKey = keyof typeof SETTINGS;

/** The definition behind a stored key: "sport.climb.tries" is described by "sport.*.tries". */
export function settingDef(key: string): SettingDef | null {
  const all = SETTINGS as Record<string, SettingDef>;
  return all[key] ?? all[key.replace(/^sport\.[a-z0-9-]+\./, 'sport.*.')] ?? null;
}

export function checkSetting(key: string, value: unknown): boolean {
  const d = settingDef(key);
  if (!d) return false;
  if (d.type === 'bool') return typeof value === 'boolean';
  if (d.type === 'choice') return typeof value === 'string' && d.options.includes(value);
  return typeof value === 'number' && value >= d.min && value <= d.max;
}
