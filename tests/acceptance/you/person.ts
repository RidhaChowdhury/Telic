import type { BodyOf } from '@/contracts/records';
import { youPage } from '@/ui/you/page';

/**
 * Somebody invented, and what You shows of them. A page draws every row of the list and none of its own. How it looks, what a
 * tap does and that nothing is empty where a figure will be is in .maestro/accept/you.yml. The tests need one name from
 * src/ui/you/page.ts, a file that loads nothing of React Native:
 *
 *   youPage(person, phone)   the rows of You, from top to bottom
 *     person   { today, sports, goal, noLossTargets, settings }, as progressPage in src/domain/trend gets them (S4-11):
 *                today          a day, such as '2026-12-30'
 *                sports         as in the `sports` record, the main one first. The caller gives them, also before there is a
 *                               record (SPORT-015)
 *                goal           the goal in force, or null
 *                noLossTargets  as in the profile: pregnant, or under 18
 *                settings       only what was changed, by its key in src/contracts/settings.ts
 *     phone    { signal, signedIn }, true or false, as settingsPages in src/ui/settings/pages gets them (S5-02). `signedIn` is
 *              true only once the server has linked this phone, not when Apple's sheet was answered and the server was not
 *
 *   A row is { id, title, line, needs, opens }.
 *     id      'settings' (the gear beside the title: its title is what VoiceOver says), 'goal', 'sports', 'signin', and, once
 *             the screens behind them are built, 'places' and 'health'. On the screen its testID is you-<id>
 *     title   the large text, or the words on the button
 *     line    the small text that belongs to it, or ''
 *     needs   '' for a row that works now, or 'Needs signal' while it is dimmed
 *     opens   the address of the screen it opens, such as '/goal'
 */
type Sports = BodyOf<'sports'>['sports'];
type Goal = BodyOf<'goal'>;
export interface Person {
  readonly today: string;
  readonly sports: Sports;
  readonly goal: Goal | null;
  readonly noLossTargets: boolean;
  readonly settings: Readonly<Record<string, string | number | boolean>>;
}
export interface Phone {
  readonly signal: boolean;
  readonly signedIn: boolean;
}
export interface Row {
  readonly id: string;
  readonly title: string;
  readonly line: string;
  readonly needs: string;
  readonly opens: string;
}

export const TODAY = '2026-12-30';
/** 171.6 lb. */
const WEIGHT_KG = 77.84;

export type Sport = readonly [id: string, name: string];
export const doing = (...sports: readonly Sport[]): Sports =>
  sports.map(([id, name]) => ({ id, name, aim: null, fixedDays: [] }));
export const CLIMBS = ['climb', 'Climbing'] as const;
export const BIKES = ['bike', 'Biking'] as const;
export const LIFTS = ['lift', 'Lifting'] as const;
export const MOBILITY = ['mobility', 'Mobility'] as const;

/** To eat a little more than is burned. It names no weight to land at. */
export const goalOf = (over: Partial<Goal> = {}): Goal => ({
  id: 'goal-1',
  direction: 'maingain',
  startedOn: '2026-12-01',
  endedOn: null,
  startWeightKg: WEIGHT_KG,
  landKg: null,
  pace: { low: 2, high: 4 },
  watch: ['strength'],
  holds: false,
  better: [],
  ...over,
});
/** From 171.6 lb to somewhere between 163 and 167. */
export const LOSING = goalOf({
  direction: 'lose',
  landKg: { low: 74, high: 76 },
  pace: { low: 0.4, high: 0.6 },
  watch: ['weight'],
});

/** To climb V5 by some day. The app keeps that in two places, and here both say the same. */
export const wantsV5 = (by: string, goal: Goal = goalOf()): Pick<Person, 'sports' | 'goal'> => ({
  sports: doing(CLIMBS, BIKES, LIFTS, MOBILITY).map((sport, i) =>
    i === 0 ? { ...sport, aim: { kind: 'grade', value: 5, unit: 'V', by } } : sport,
  ),
  goal: { ...goal, better: [{ sportId: 'climb', text: 'V5', by }] },
});

/** Climbs first, then bikes, lifts and does mobility, and has said nothing about what to get better at. */
export const aPerson = (over: Partial<Person> = {}): Person => ({
  today: TODAY,
  sports: doing(CLIMBS, BIKES, LIFTS, MOBILITY),
  goal: goalOf(),
  noLossTargets: false,
  settings: {},
  ...over,
});
export const PHONE: Phone = { signal: true, signedIn: false };

export const rowsOf = (over: Partial<Person> = {}, phone: Partial<Phone> = {}): readonly Row[] => {
  const rows = youPage(aPerson(over), { ...PHONE, ...phone });
  if (rows.length === 0) throw new Error('There is nothing on You.');
  return rows;
};
export const rowOf = (id: string, over: Partial<Person> = {}, phone: Partial<Phone> = {}) => {
  const found = rowsOf(over, phone).filter((row) => row.id === id);
  if (found.length !== 1 || !found[0]) throw new Error(`There are ${found.length} rows "${id}", not one.`);
  return found[0];
};
/** Everything a person reads or hears on a row. */
export const wordsOf = ({ title, line }: Row) => `${title}\n${line}`;

/** Everybody the page has to work for. */
export const EVERYBODY: readonly (readonly [who: string, over: Partial<Person>])[] = [
  ['wants to climb V5', wantsV5('2027-04-30')],
  ['has said nothing about what to get better at', {}],
  ['is losing weight', { goal: LOSING }],
  ['has no goal', { goal: null }],
  ['picked no sport', { sports: [] }],
  ['has neither a goal nor a sport', { goal: null, sports: [] }],
  ['hides their weight', { goal: LOSING, settings: { 'weight.hide': true } }],
  ['is pregnant', { goal: null, noLossTargets: true }],
];
