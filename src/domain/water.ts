/** Amounts of water: typed, stepped, switched between ounces and milliliters, and written out. Kept in milliliters. */
export const ML_PER_OZ = 29.5735;

export type WaterUnit = 'oz' | 'ml';

/** What the water sheet shows. */
export interface WaterAmount {
  /** The number as typed or written, with no thousands comma, so more digits can follow it. */
  readonly text: string;
  readonly unit: WaterUnit;
  /** Never rounded. Null while there is no number, or one over the limit. */
  readonly ml: number | null;
  readonly message: string | null;
}

/** One rule said in each unit. 160 oz is a little over 4,730 ml, so each number is judged only where it was typed. */
const LIMIT: Record<WaterUnit, number> = { oz: 160, ml: 4730 };
const MESSAGE: Record<WaterUnit, string> = {
  oz: 'The most for one entry is 160 oz.',
  ml: 'The most for one entry is 4,730 ml.',
};
const STEPS: Record<WaterUnit, { small: number; upTo: number; large: number }> = {
  oz: { small: 2, upTo: 40, large: 4 },
  ml: { small: 50, upTo: 1200, large: 100 },
};
/** The smallest drink the records allow. */
const LEAST_ML = 1;

const tenth = (n: number) => Math.round(n * 10) / 10;
const withCommas = (n: number) => {
  const [whole = '0', part] = String(n).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return part ? `${grouped}.${part}` : grouped;
};

/** The number in a text, or null when it holds none. A comma counts as the decimal point. */
function read(text: string): number | null {
  const plain = text.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
}

const toMl = (n: number, unit: WaterUnit) => (unit === 'oz' ? n * ML_PER_OZ : n);

/** A stored amount as a number for the screen. */
function shown(ml: number, unit: WaterUnit): number {
  if (unit === 'oz') return tenth(ml / ML_PER_OZ);
  // An amount typed in milliliters keeps its decimal. One that came from ounces is a whole number.
  return Math.abs(ml - tenth(ml)) < 1e-6 ? tenth(ml) : Math.round(ml);
}

/** What a keypad entry means. One decimal is kept, more are dropped. */
export function typeAmount(text: string, unit: WaterUnit): WaterAmount {
  const kept = text.trim().replace(/^(\d*[.,]\d).*$/, '$1');
  const n = read(kept);
  if (n === null) return { text: kept, unit, ml: null, message: null };
  if (n > LIMIT[unit]) return { text: kept, unit, ml: null, message: MESSAGE[unit] };
  return { text: kept, unit, ml: toMl(n, unit), message: null };
}

/** What stays on the sheet after Done: the same amount, without a decimal point that nothing followed. */
export const typed = (a: WaterAmount): WaterAmount => ({ ...a, text: a.text.replace(/[.,]$/, '') });

/** A stored amount, written in a unit. It was allowed once, so it is not judged again. */
export function amountOf(ml: number, unit: WaterUnit): WaterAmount {
  return { text: String(Math.min(shown(ml, unit), LIMIT[unit])), unit, ml, message: null };
}

/** The same amount in the other unit. What is stored does not move, however often it is switched. */
export function switchUnit(a: WaterAmount, unit: WaterUnit): WaterAmount {
  if (a.unit === unit) return a;
  if (a.ml !== null) return amountOf(a.ml, unit);
  const n = read(a.text);
  if (n === null) return { text: '', unit, ml: null, message: null };
  // Over the limit there, so it must also read as over the limit here.
  const least = LIMIT[unit] + (unit === 'oz' ? 0.1 : 1);
  const over = Math.max(shown(toMl(n, a.unit), unit), least);
  return { text: String(over), unit, ml: null, message: MESSAGE[unit] };
}

export const canAdd = (a: WaterAmount): boolean => a.ml !== null && a.ml >= LEAST_ML;

/** Plus and minus. Small steps up to a large bottle, larger ones after it. */
export function stepAmount(a: WaterAmount, dir: 1 | -1): WaterAmount {
  const { small, upTo, large } = STEPS[a.unit];
  const n = read(a.text) ?? 0;
  const moved = dir > 0 ? n + (n >= upTo ? large : small) : n > upTo ? Math.max(upTo, n - large) : n - small;
  const next = tenth(Math.min(LIMIT[a.unit], Math.max(0, moved)));
  return next === n ? a : typeAmount(String(next), a.unit);
}

/** What the sheet opens with: a common bottle. */
export const startAmount = (unit: WaterUnit): WaterAmount => typeAmount(unit === 'oz' ? '16' : '500', unit);

/** A total: "16 oz", "2,500 ml". Add up first and round here, once, so every screen shows the same number. */
export const formatWater = (ml: number, unit: WaterUnit): string =>
  `${withCommas(Math.round(unit === 'oz' ? ml / ML_PER_OZ : ml))} ${unit}`;

/** One drink, as it was typed: "16.9 oz". */
export const formatDrink = (ml: number, unit: WaterUnit): string => `${withCommas(read(amountOf(ml, unit).text) ?? 0)} ${unit}`;

export const ofTarget = (ml: number, targetMl: number, unit: WaterUnit): string =>
  `${formatWater(ml, unit)} of ${formatWater(targetMl, unit)}`;

export function spokenAmount(a: WaterAmount): string {
  const n = read(a.text) ?? 0;
  const word = a.unit === 'oz' ? 'ounce' : 'milliliter';
  return `${withCommas(n)} ${word}${n === 1 ? '' : 's'}`;
}

export const addTitle = (a: WaterAmount): string =>
  canAdd(a) ? `Add ${withCommas(read(a.text) ?? 0)} ${a.unit}` : 'Nothing to add';
