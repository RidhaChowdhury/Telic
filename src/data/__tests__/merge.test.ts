import { EMPTY_RAW, type Sample } from '@/domain/types';

import { mergeRaw } from '../merge';

const at = (day: number, hour: number, value: number, sourceName: string): Sample => ({
  at: new Date(2026, 11, day, hour),
  value,
  sourceName,
});
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const watch = (from: number, to: number, hour = 6) => days(from, to).map((d) => at(d, hour, 60, 'Apple Watch'));
const fitbit = (from: number, to: number) => days(from, to).map((d) => at(d, 6, 30, 'Google Health'));
const merged = (apple: Sample[], google: Sample[]) =>
  mergeRaw([
    { ...EMPTY_RAW, hrv: apple },
    { ...EMPTY_RAW, hrv: google },
  ]).hrv;

describe('mergeRaw HRV', () => {
  it('takes every reading from one source', () => {
    expect(merged(watch(3, 3), fitbit(1, 3))).toEqual(fitbit(1, 3));
    expect(merged(watch(1, 20), fitbit(18, 20))).toEqual(watch(1, 20));
  });

  it('does not let daytime Watch readings push out Fitbit nights', () => {
    expect(merged(watch(1, 20, 14), fitbit(15, 20))).toEqual(fitbit(15, 20));
  });

  it('moves to a new wearable after about a week, despite months of older readings', () => {
    expect(merged(watch(1, 14), fitbit(15, 18))).toEqual(watch(1, 14));
    expect(merged(watch(1, 14), fitbit(15, 21))).toEqual(watch(1, 14));
    expect(merged(watch(1, 14), fitbit(15, 22))).toEqual(fitbit(15, 22));
  });

  it('prefers the connected source on a tie, and copes with none', () => {
    expect(merged(watch(1, 5), fitbit(1, 5))).toEqual(fitbit(1, 5));
    expect(merged(watch(1, 5), [])).toEqual(watch(1, 5));
    expect(merged([], [])).toEqual([]);
  });
});
