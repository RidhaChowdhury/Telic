import { addDays } from '../dates';
import { trendChange, type TrendPoint } from '../trendChange';

const TODAY = '2026-12-21';

/** Values in date order, the last one being today. */
const series = (values: (number | null)[]): TrendPoint[] =>
  values.map((value, i) => ({ day: addDays(TODAY, i - values.length + 1), value }));

const days = (n: number, value: number | null) => Array<number | null>(n).fill(value);

const byMedian = (points: TrendPoint[]) => trendChange(points, { today: TODAY, mode: 'median' });
const byTotal = (points: TrendPoint[]) => trendChange(points, { today: TODAY, mode: 'total' });

describe('trendChange', () => {
  it('says nothing with fewer than 3 readings in either window', () => {
    const two = [...days(12, null), 50, 50];
    const full = days(14, 60);
    expect(byMedian(series([...two, ...full]))).toBeNull();
    expect(byMedian(series([...full, ...two]))).toBeNull();
    expect(byMedian([])).toBeNull();
  });

  it('compares once both windows have 3 readings', () => {
    const three = (v: number) => [...days(11, null), v, v, v];
    expect(byMedian(series([...three(50), ...three(54)]))).toBe(4);
  });

  it('reports up, down and level', () => {
    expect(byMedian(series([...days(14, 50), ...days(14, 55)]))).toBe(5);
    expect(byMedian(series([...days(14, 55), ...days(14, 50)]))).toBe(-5);
    expect(byMedian(series(days(28, 50)))).toBe(0);
  });

  it('takes the median or the total of each window', () => {
    // One big day moves a total but not a median.
    const points = series([...days(14, 10), 150, ...days(13, 10), 0]);
    expect(byMedian(points)).toBe(0);
    expect(byTotal(points)).toBe(140);
  });

  it('leaves unfinished today out of a total', () => {
    // 14 complete days before today against the 14 before those.
    const points = series([...days(14, 30), ...days(14, 40), 500]);
    expect(byTotal(points)).toBe(140);
  });

  it('can leave today out of a median', () => {
    // Two full days and a barely started today are not yet three readings.
    const points = series([...days(14, 2000), ...days(12, null), 2400, 2400, 100]);
    expect(byMedian(points)).toBe(400);
    expect(trendChange(points, { today: TODAY, mode: 'median', excludeToday: true })).toBeNull();
  });

  it('needs every day of both windows for a total', () => {
    expect(byTotal(series(days(28, 30)))).toBeNull();
    expect(byTotal(series(days(29, 30)))).toBe(0);
  });
});
