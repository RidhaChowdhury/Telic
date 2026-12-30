import { startOfDay } from '@/domain/dates';
import { inUnit, type HistoryRow } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';

export type Metric = 'e1rm' | 'heaviest' | 'volume';

export const METRIC_LABEL: Readonly<Record<Metric, string>> = { e1rm: 'e1RM', heaviest: 'Heaviest', volume: 'Volume' };

export interface Point {
  readonly day: string;
  /** Midnight of that day, in ms. */
  readonly t: number;
  /** In the user's unit. */
  readonly v: number;
}

/** One point per session, oldest first. Sessions without a weight (reps only) have no point. */
export function seriesFor(rows: readonly HistoryRow[], metric: Metric, unit: WeightUnit): Point[] {
  const pick = (r: HistoryRow) => (metric === 'e1rm' ? r.e1rmKg : metric === 'heaviest' ? r.heaviestKg : r.volumeKg);
  return [...rows]
    .reverse()
    .filter((r) => pick(r) > 0)
    .map((r) => ({ day: r.day, t: startOfDay(r.day).getTime(), v: inUnit(pick(r), unit) }));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

export const shortDate = (t: number) => {
  const d = new Date(t);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
};

export interface Layout {
  readonly points: readonly { x: number; y: number; v: number; day: string }[];
  /** At most three: bottom, middle, top of the scale. */
  readonly grid: readonly { y: number; value: number }[];
  readonly xTicks: readonly { x: number; label: string }[];
}

interface Box {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Turns a series into pixels. Works for one point and for hundreds. */
export function layoutLine(series: readonly Point[], box: Box): Layout {
  if (series.length === 0) return { points: [], grid: [], xTicks: [] };
  const vs = series.map((p) => p.v);
  let lo = Math.min(...vs);
  let hi = Math.max(...vs);
  const pad = hi === lo ? Math.max(1, hi * 0.05) : (hi - lo) * 0.12;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const plotW = box.width - box.left - box.right;
  const plotH = box.height - box.top - box.bottom;
  const t0 = series[0]!.t;
  const t1 = series[series.length - 1]!.t;
  const x = (t: number) => box.left + (t1 === t0 ? plotW / 2 : ((t - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => box.top + plotH - ((v - lo) / (hi - lo)) * plotH;

  const xTicks: { x: number; label: string }[] = [];
  if (t1 - t0 >= 60 * DAY_MS) {
    const months: number[] = [];
    const d = new Date(t0);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    while (d.getTime() <= t1) {
      months.push(d.getTime());
      d.setMonth(d.getMonth() + 1);
    }
    const step = Math.ceil(months.length / 4);
    for (let i = 0; i < months.length; i += step)
      xTicks.push({ x: x(months[i]!), label: MONTHS[new Date(months[i]!).getMonth()]! });
  } else {
    xTicks.push({ x: x(t0), label: shortDate(t0) });
    if (t1 !== t0) xTicks.push({ x: x(t1), label: shortDate(t1) });
  }

  return {
    points: series.map((p) => ({ x: x(p.t), y: y(p.v), v: p.v, day: p.day })),
    grid: [lo, (lo + hi) / 2, hi].map((value) => ({ y: y(value), value })),
    xTicks,
  };
}

/** "225 lb" or "21,480 lb": what the chart's labels and its spoken summary say. */
export const axisNumber = (v: number) => Math.round(v).toLocaleString('en-US');

export function chartSummary(series: readonly Point[], metric: Metric, unit: WeightUnit): string {
  if (series.length === 0) return `${METRIC_LABEL[metric]}: no data yet.`;
  const first = series[0]!;
  const last = series[series.length - 1]!;
  const best = Math.max(...series.map((p) => p.v));
  const n = series.length === 1 ? '1 session' : `${series.length} sessions`;
  return `${METRIC_LABEL[metric]} over ${n}. First ${axisNumber(first.v)} ${unit} on ${shortDate(first.t)}, last ${axisNumber(last.v)} ${unit} on ${shortDate(last.t)}, best ${axisNumber(best)} ${unit}.`;
}
