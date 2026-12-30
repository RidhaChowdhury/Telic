import type { HistoryRow } from '@/domain/lifting';

import { axisNumber, chartSummary, layoutLine, seriesFor } from '../chartMath';

const row = (day: string, e1rmKg: number, heaviestKg = e1rmKg, volumeKg = e1rmKg * 4): HistoryRow => ({
  sessionId: day,
  day,
  startedAt: `${day}T10:00:00Z`,
  e1rmKg,
  heaviestKg,
  volumeKg,
  best: null,
  sets: [],
  prs: [],
});

const box = { width: 300, height: 160, left: 40, right: 16, top: 20, bottom: 24 };

describe('seriesFor', () => {
  it('runs oldest first, in the user unit, and skips sessions without weight', () => {
    const s = seriesFor([row('2026-12-21', 100), row('2026-12-14', 0), row('2026-12-07', 90)], 'e1rm', 'kg');
    expect(s.map((p) => [p.day, p.v])).toEqual([
      ['2026-12-07', 90],
      ['2026-12-21', 100],
    ]);
    expect(seriesFor([row('2026-12-07', 100)], 'e1rm', 'lb')[0]!.v).toBeCloseTo(220.46, 1);
  });
  it('picks the metric', () => {
    const r = [row('2026-12-07', 100, 80, 900)];
    expect(seriesFor(r, 'heaviest', 'kg')[0]!.v).toBe(80);
    expect(seriesFor(r, 'volume', 'kg')[0]!.v).toBe(900);
  });
});

describe('layoutLine', () => {
  it('draws nothing for no data', () => {
    expect(layoutLine([], box)).toEqual({ points: [], grid: [], xTicks: [] });
  });
  it('centres one point and still gives a scale', () => {
    const l = layoutLine(seriesFor([row('2026-12-07', 100)], 'e1rm', 'kg'), box);
    expect(l.points).toHaveLength(1);
    expect(l.points[0]!.x).toBe(box.left + (box.width - box.left - box.right) / 2);
    expect(l.grid).toHaveLength(3);
    expect(l.xTicks).toHaveLength(1);
  });
  it('reads well with two points: ends on the edges, higher is up, two date labels', () => {
    const l = layoutLine(seriesFor([row('2026-12-14', 100), row('2026-12-07', 90)], 'e1rm', 'kg'), box);
    expect(l.points[0]!.x).toBe(box.left);
    expect(l.points[1]!.x).toBe(box.width - box.right);
    expect(l.points[1]!.y).toBeLessThan(l.points[0]!.y);
    expect(l.xTicks.map((t) => t.label)).toEqual(['Dec 7', 'Dec 14']);
  });
  it('stays inside the box with 150 sessions, with at most 4 month labels and 3 gridlines', () => {
    const rows = Array.from({ length: 150 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 1) + (149 - i) * 2 * 86_400_000);
      return row(d.toISOString().slice(0, 10), 100 + ((i * 37) % 23));
    });
    const l = layoutLine(seriesFor(rows, 'e1rm', 'kg'), box);
    expect(l.points).toHaveLength(150);
    for (const p of l.points) {
      expect(p.x).toBeGreaterThanOrEqual(box.left);
      expect(p.x).toBeLessThanOrEqual(box.width - box.right);
      expect(p.y).toBeGreaterThanOrEqual(box.top);
      expect(p.y).toBeLessThanOrEqual(box.height - box.bottom);
    }
    expect(l.grid).toHaveLength(3);
    expect(l.xTicks.length).toBeLessThanOrEqual(4);
    expect(l.xTicks.length).toBeGreaterThan(1);
    expect(l.xTicks.every((t) => /^[A-Z][a-z]{2}$/.test(t.label))).toBe(true);
  });
});

describe('chartSummary', () => {
  it('states first, last and best', () => {
    const s = seriesFor([row('2026-12-14', 100), row('2026-12-07', 120)], 'e1rm', 'kg');
    expect(chartSummary(s, 'e1rm', 'kg')).toBe(
      'e1RM over 2 sessions. First 120 kg on Dec 7, last 100 kg on Dec 14, best 120 kg.',
    );
    expect(chartSummary([], 'volume', 'kg')).toBe('Volume: no data yet.');
    expect(axisNumber(21480)).toBe('21,480');
  });
});
