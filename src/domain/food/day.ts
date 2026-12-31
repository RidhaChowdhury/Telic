import { entryNutrients, type FoodEntry } from '../log';

/** The numbers of a day of food. They are added up exactly, and rounded once, in `dayNumbers` and `targetNumbers`. */

const MACROS = ['proteinG', 'carbsG', 'fatG'] as const;
export type Macro = (typeof MACROS)[number];
export type FoodNumbers = Readonly<Record<'kcal' | Macro, number>>;

export interface DayTotals extends FoodNumbers {
  /** The macros that no food of the day gives. Their 0 above means "not known": `dayNumbers` makes it null. */
  readonly unknown: readonly Macro[];
}

/** Whole numbers for the screen. Null = not known, or no target. */
export interface DayNumber {
  readonly eaten: number | null;
  readonly target: number | null;
  /** Below 0 when the day is over. */
  readonly left: number | null;
}

/** Fat's part of the calories. Carbs are the rest. */
const FAT_SHARE = 0.27;
const KCAL_PER_G = { proteinG: 4, carbsG: 4, fatG: 9 } as const;

/** Adding tenths can end just under a half. Without this, the same foods in another order could show 1 less. */
const whole = (n: number) => Math.round(n + 1e-9);

/** A food that does not give a macro adds nothing to it. When none of them does, the macro is unknown. */
export function dayTotals(entries: readonly Pick<FoodEntry, 'item' | 'quantity'>[]): DayTotals {
  const foods = entries.map(entryNutrients);
  const total = (part: 'kcal' | Macro) => foods.reduce((sum, food) => sum + (food[part] ?? 0), 0);
  return {
    kcal: total('kcal'),
    proteinG: total('proteinG'),
    carbsG: total('carbsG'),
    fatG: total('fatG'),
    unknown: foods.length ? MACROS.filter((macro) => foods.every((food) => food[macro] === null)) : [],
  };
}

/** The four numbers of a target, as every screen shows them. */
export const targetNumbers = (target: FoodNumbers): FoodNumbers => ({
  kcal: whole(target.kcal),
  proteinG: whole(target.proteinG),
  carbsG: whole(target.carbsG),
  fatG: whole(target.fatG),
});

/** What was eaten, the target and what is left. The three agree: eaten and left add up to the target. */
export function dayNumbers(totals: DayTotals, target: FoodNumbers | null): Readonly<Record<'kcal' | Macro, DayNumber>> {
  const goals = target && targetNumbers(target);
  const row = (part: 'kcal' | Macro): DayNumber => {
    const eaten = part !== 'kcal' && totals.unknown.includes(part) ? null : whole(totals[part]);
    const goal = goals ? goals[part] : null;
    return { eaten, target: goal, left: eaten === null || goal === null ? null : goal - eaten };
  };
  return { kcal: row('kcal'), proteinG: row('proteinG'), carbsG: row('carbsG'), fatG: row('fatG') };
}

/** The big line of the day: "1,460 kcal left", "120 kcal over". Without a target, "1,340 kcal eaten". */
export function dayHeadline(totals: DayTotals, target: FoodNumbers | null): string {
  const { left } = dayNumbers(totals, target).kcal;
  const say = (n: number) => `${Math.abs(n).toLocaleString('en-US')} kcal`;
  if (left === null) return `${say(whole(totals.kcal))} eaten`;
  return `${say(left)} ${left < 0 ? 'over' : 'left'}`;
}

/** The whole target from the two numbers a goal sets. Fat gives way when protein leaves less than its part. */
export function macroTargets(kcal: number, proteinG: number): FoodNumbers {
  const afterProtein = Math.max(0, kcal - proteinG * KCAL_PER_G.proteinG);
  const fatG = Math.round(Math.min(kcal * FAT_SHARE, afterProtein) / KCAL_PER_G.fatG);
  const carbsG = Math.max(0, Math.round((afterProtein - fatG * KCAL_PER_G.fatG) / KCAL_PER_G.carbsG));
  return { kcal, proteinG, carbsG, fatG };
}
