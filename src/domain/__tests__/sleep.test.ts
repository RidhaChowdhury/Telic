import { buildNights } from '../sleep';
import type { SleepSegment } from '../types';
import { at, night } from './helpers';

describe('buildNights', () => {
  it('attributes a night to the wake-up day', () => {
    const nights = buildNights([night('2026-12-10', 23, 7)]);
    expect([...nights.keys()]).toEqual(['2026-12-10']);
    expect(nights.get('2026-12-10')!.asleepMin).toBe(480);
  });

  it('counts sleep that starts after midnight toward the same morning', () => {
    const seg: SleepSegment = { start: at('2026-12-10', 1), end: at('2026-12-10', 8), stage: 'core', sourceName: 'W' };
    expect([...buildNights([seg]).keys()]).toEqual(['2026-12-10']);
  });

  it('does not double count two devices recording the same night', () => {
    const nights = buildNights([night('2026-12-10', 23, 7, 'Apple Watch'), night('2026-12-10', 23, 6, 'Google Health')]);
    const n = nights.get('2026-12-10')!;
    expect(n.asleepMin).toBe(480);
    expect(n.sourceName).toBe('Apple Watch');
  });

  it('unions overlapping segments from one source and excludes awake time', () => {
    const d = '2026-12-10';
    const segs: SleepSegment[] = [
      { start: at('2026-12-09', 23), end: at(d, 2), stage: 'core', sourceName: 'W' },
      { start: at(d, 1), end: at(d, 3), stage: 'deep', sourceName: 'W' }, // overlaps by 1h
      { start: at(d, 3), end: at(d, 4), stage: 'awake', sourceName: 'W' },
      { start: at(d, 4), end: at(d, 7), stage: 'rem', sourceName: 'W' },
      { start: at('2026-12-09', 22, 30), end: at(d, 7, 15), stage: 'inBed', sourceName: 'W' },
    ];
    const n = buildNights(segs).get(d)!;
    expect(n.asleepMin).toBe(7 * 60); // 23-03 (4h) + 04-07 (3h)
    expect(n.awakeMin).toBe(60);
    expect(n.deepMin).toBe(120);
    expect(n.inBedMin).toBe(8 * 60 + 45);
  });

  it('ignores a source that has only in-bed data', () => {
    const inBed: SleepSegment = { start: at('2026-12-09', 22), end: at('2026-12-10', 8), stage: 'inBed', sourceName: 'Phone' };
    expect(buildNights([inBed]).size).toBe(0);
  });
});
