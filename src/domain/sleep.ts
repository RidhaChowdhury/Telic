import { nightKeyFor } from './dates';
import type { DayKey, Night, SleepSegment, SleepStage } from './types';

const ASLEEP: ReadonlySet<SleepStage> = new Set(['asleep', 'core', 'deep', 'rem']);

type Span = [number, number];

/** Total minutes covered by possibly-overlapping spans. */
function unionMinutes(spans: Span[]): number {
  if (spans.length === 0) return 0;
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curS, curE] = sorted[0]!;
  for (const [s, e] of sorted.slice(1)) {
    if (s <= curE) {
      curE = Math.max(curE, e);
    } else {
      total += curE - curS;
      curS = s;
      curE = e;
    }
  }
  total += curE - curS;
  return total / 60_000;
}

function stageMinutes(segs: SleepSegment[], stage: SleepStage): number {
  return unionMinutes(segs.filter((s) => s.stage === stage).map((s) => [s.start.getTime(), s.end.getTime()]));
}

/**
 * Turns raw sleep segments into one night per wake-up day.
 *
 * Several devices can record the same night (Apple Watch, iPhone, Google
 * Health syncing a Fitbit). Adding them would double count, so per night we
 * keep the single source with the most time asleep. Within that source,
 * overlapping segments are unioned.
 */
export function buildNights(segments: readonly SleepSegment[]): Map<DayKey, Night> {
  const byNightAndSource = new Map<DayKey, Map<string, SleepSegment[]>>();
  for (const seg of segments) {
    if (seg.end <= seg.start) continue;
    const key = nightKeyFor(seg.start);
    let bySource = byNightAndSource.get(key);
    if (!bySource) byNightAndSource.set(key, (bySource = new Map()));
    const list = bySource.get(seg.sourceName) ?? [];
    list.push(seg);
    bySource.set(seg.sourceName, list);
  }

  const nights = new Map<DayKey, Night>();
  for (const [day, bySource] of byNightAndSource) {
    let best: Night | null = null;
    for (const [sourceName, segs] of bySource) {
      const asleepSpans: Span[] = segs.filter((s) => ASLEEP.has(s.stage)).map((s) => [s.start.getTime(), s.end.getTime()]);
      const asleepMin = unionMinutes(asleepSpans);
      if (asleepMin <= 0) continue;
      const allSpans: Span[] = segs.map((s) => [s.start.getTime(), s.end.getTime()]);
      const start = new Date(Math.min(...allSpans.map((s) => s[0])));
      const end = new Date(Math.max(...allSpans.map((s) => s[1])));
      const night: Night = {
        day,
        asleepMin,
        inBedMin: unionMinutes(allSpans),
        start,
        end,
        deepMin: stageMinutes(segs, 'deep'),
        remMin: stageMinutes(segs, 'rem'),
        awakeMin: stageMinutes(segs, 'awake'),
        sourceName,
      };
      if (!best || night.asleepMin > best.asleepMin) best = night;
    }
    if (best) nights.set(day, best);
  }
  return nights;
}
