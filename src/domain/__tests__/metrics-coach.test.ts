import { coach, loadRatio } from '../coach';
import { addDays } from '../dates';
import { buildDailyMetrics } from '../metrics';
import { scoreHistory } from '../score';
import { DEFAULT_SETTINGS, type RawHealthData, type Workout } from '../types';
import { at, sample, steadyRaw } from './helpers';

const LAST = '2026-12-16';

describe('buildDailyMetrics', () => {
  it('uses overnight HRV only, attributing 20:00+ readings to the next morning', () => {
    const raw: RawHealthData = {
      hrv: [sample('2026-12-15', 22, 40), sample(LAST, 4, 90), sample(LAST, 15, 200)],
      restingHr: [],
      sleep: [],
      steps: [],
      workouts: [],
    };
    const [day] = buildDailyMetrics(raw, LAST, LAST);
    expect(day!.hrv).toBeCloseTo(60); // geometric mean of 40 and 90; 15:00 reading ignored
  });

  it("carries yesterday's resting HR when today's is not in yet", () => {
    const raw: RawHealthData = { hrv: [], restingHr: [sample('2026-12-15', 12, 58)], sleep: [], steps: [], workouts: [] };
    const [, today] = buildDailyMetrics(raw, '2026-12-15', LAST);
    expect(today!.restingHr).toBe(58);
    expect(today!.restingHrCarried).toBe(true);
  });
});

function run(raw: RawHealthData) {
  const history = buildDailyMetrics(raw, addDays(LAST, -29), LAST);
  return coach(history, scoreHistory(history, DEFAULT_SETTINGS), DEFAULT_SETTINGS);
}

describe('coach', () => {
  it('orders a rest day and cites the numbers on a bad morning', () => {
    const base = steadyRaw(LAST, 30);
    const raw: RawHealthData = {
      ...base,
      hrv: [...base.hrv.slice(0, -1), sample(LAST, 3, 30)],
      restingHr: [...base.restingHr.slice(0, -1), sample(LAST, 12, 64)],
      // Bed at 01:00, up at 06:00: 5h against an 8h target.
      sleep: [...base.sleep.slice(0, -1), { start: at(LAST, 1), end: at(LAST, 6), stage: 'asleep', sourceName: 'Apple Watch' }],
    };
    const d = run(raw);
    expect(d.call).toBe('Rest day.');
    const ids = d.lines.map((l) => l.id);
    expect(ids).toEqual(expect.arrayContaining(['hrv-low', 'rhr-high', 'sleep-short']));
    expect(d.lines.find((l) => l.id === 'sleep-short')!.text).toMatch(/Lights out by \d\d:\d\d/);
    expect(d.lines.length).toBeLessThanOrEqual(4);
    expect(d.lines[0]!.priority).toBe('critical');
  });

  it('explains a partial score when HRV is missing', () => {
    const base = steadyRaw(LAST, 30);
    const d = run({ ...base, hrv: [] });
    expect(d.lines.map((l) => l.id)).toContain('no-hrv');
  });

  it('flags a training load spike', () => {
    const base = steadyRaw(LAST, 30);
    const workouts: Workout[] = [];
    for (let i = 0; i < 28; i++) {
      const day = addDays(LAST, -i);
      const minutes = i < 7 ? 90 : 30; // this week 630 min vs ~285/week average
      workouts.push({
        start: at(day, 18),
        end: at(day, 19),
        activity: 'running',
        durationMin: minutes,
        energyKcal: null,
        sourceName: 'W',
      });
    }
    const r = loadRatio(buildDailyMetrics({ ...base, workouts }, addDays(LAST, -29), LAST));
    expect(r.ratio!).toBeGreaterThan(1.5);
    expect(run({ ...base, workouts }).lines.map((l) => l.id)).toContain('load-spike');
  });
});
