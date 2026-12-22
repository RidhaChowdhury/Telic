import { EMPTY_RAW, type Sample } from '@/domain/types';

import { mergeRaw } from '../merge';

const hrv = (day: number, value: number, sourceName: string): Sample => ({ at: new Date(2026, 11, day, 6), value, sourceName });

describe('mergeRaw HRV', () => {
  const fitbit = [1, 2, 3].map((d) => hrv(d, 30, 'Google Health'));

  it('never mixes two measures: the source with more days supplies all of it', () => {
    const watch = [hrv(3, 60, 'Apple Watch'), hrv(3, 62, 'Apple Watch'), hrv(3, 64, 'Apple Watch'), hrv(3, 66, 'Apple Watch')];
    const out = mergeRaw([
      { ...EMPTY_RAW, hrv: watch },
      { ...EMPTY_RAW, hrv: fitbit },
    ]);
    expect(out.hrv).toEqual(fitbit);
  });

  it('uses the only source that has any', () => {
    expect(mergeRaw([EMPTY_RAW, { ...EMPTY_RAW, hrv: fitbit }]).hrv).toEqual(fitbit);
    expect(mergeRaw([EMPTY_RAW]).hrv).toEqual([]);
  });
});
