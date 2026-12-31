import { median, MIN_BASELINE_DAYS } from '../baseline';
import { formatDuration } from '../dates';
import type { DayMetrics, Night } from '../types';
import { clockMin, laterBy } from './clock';

/** The words of the sleep card (docs/specs/today.md, section 7). The hours and the target are those of the recovery score. */
export interface SleepCard {
  readonly title: string;
  /** How far from the target, and one cause. '' when no sleep was recorded. */
  readonly line: string;
  /** The stage that is furthest from usual, when it is far enough. */
  readonly stage: string | null;
}

const USUAL_NIGHTS = 30;
/** This close to the target is the target. */
const CLOSE_MIN = 5;
/** Smaller differences from a usual night are not named. */
const CAUSE_MIN = 30;
const STAGE_SHARE = 0.15;

/** "1h 58m", "35m" */
const length = (min: number) => (Math.round(min) < 60 ? `${Math.round(min)}m` : formatDuration(min));
const target = (min: number) => (min % 60 === 0 ? `${min / 60} hours` : length(min));

/** How much more of something the last night had than a usual one, or 0 while nothing is known to be usual. */
function overUsual(before: readonly Night[], more: (usual: Night) => number): number {
  return before.length < MIN_BASELINE_DAYS ? 0 : median(before.map(more));
}

/** The first cause that is true. */
function causeOf(night: Night, before: readonly Night[], short: number): string | null {
  // Compared on the clock with each night, so a bedtime around midnight and the change of clocks both work.
  const earlier = overUsual(before, (u) => laterBy(clockMin(u.end), clockMin(night.end)));
  if (earlier >= CAUSE_MIN && earlier >= short / 2) return `woke ${length(earlier)} earlier than usual`;
  const later = overUsual(before, (u) => laterBy(clockMin(night.start), clockMin(u.start)));
  if (later >= CAUSE_MIN) return `in bed ${length(later)} later than usual`;
  const awake = overUsual(before, (u) => night.awakeMin - u.awakeMin);
  return awake >= CAUSE_MIN ? `awake ${length(night.awakeMin)} of it` : null;
}

const STAGES: readonly (readonly [name: string, minutes: (n: Night) => number])[] = [
  ['Deep', (n) => n.deepMin],
  ['REM', (n) => n.remMin],
  ['Core', (n) => n.asleepMin - n.deepMin - n.remMin],
];
const hasStages = (n: Night) => n.deepMin + n.remMin > 0;

function stageOf(night: Night, before: readonly Night[]): string | null {
  const staged = before.filter(hasStages);
  if (!hasStages(night) || staged.length < MIN_BASELINE_DAYS) return null;
  const off = STAGES.map(([name, minutes]) => {
    const usual = median(staged.map(minutes));
    const more = minutes(night) - usual;
    return { name, now: minutes(night), more, share: usual > 0 ? Math.abs(more) / usual : 0 };
  });
  const furthest = off.reduce((a, b) => (b.share > a.share ? b : a));
  if (furthest.share < STAGE_SHARE) return null;
  const { name, now, more } = furthest;
  return `${name} ${length(now)}, ${length(Math.abs(more))} ${more < 0 ? 'less' : 'more'} than usual`;
}

/** `days` is what the score was worked out from, this morning last. */
export function sleepCard(days: readonly DayMetrics[], targetMin: number): SleepCard {
  const night = days.at(-1)?.sleep ?? null;
  if (!night) return { title: 'No sleep recorded', line: '', stage: null };
  const before = days.slice(-1 - USUAL_NIGHTS, -1).flatMap((d) => (d.sleep ? [d.sleep] : []));
  const short = targetMin - Math.round(night.asleepMin);
  const all = `All ${target(targetMin)}`;
  const line =
    short > CLOSE_MIN
      ? [`${length(short)} short`, causeOf(night, before, short)].filter(Boolean).join(' · ')
      : short < -CLOSE_MIN
        ? `${all} and ${length(-short)} more`
        : all;
  return { title: `You slept ${formatDuration(night.asleepMin)}`, line, stage: stageOf(night, before) };
}
