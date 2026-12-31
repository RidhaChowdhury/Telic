import { at, steadyRaw } from '../../domain/__tests__/helpers';
import { MIN_BASELINE_DAYS, nightsIn } from '../../domain/baseline';
import { coach } from '../../domain/coach';
import { addDays } from '../../domain/dates';
import { DEFAULT_PREFS, DEFAULT_PROFILE, type CoachPrefs, type Profile } from '../../domain/log';
import { buildDailyMetrics } from '../../domain/metrics';
import { dailyPlan } from '../../domain/plan';
import { scoreHistory } from '../../domain/score';
import { DEFAULT_SETTINGS, type Band } from '../../domain/types';
import { coachCall } from '../kit/coachCall';

const DAY = '2026-12-17';
const NOW = at(DAY, 9);
const runner: Profile = { ...DEFAULT_PROFILE, sex: 'female', birthYear: 1990, heightCm: 170, weightKg: 65, focus: 'running' };

/** What the Coach tab is given, from the same rules Today uses. */
function tab({
  nights = 30,
  band,
  onSkipped = null,
}: {
  nights?: number;
  band?: Band;
  onSkipped?: CoachPrefs['onSkippedWorkout'];
}) {
  const days = buildDailyMetrics(steadyRaw(DAY, nights + 1), addDays(DAY, -nights), DAY);
  const scored = scoreHistory(days, DEFAULT_SETTINGS);
  // The band is set by hand, on today and the day before, so each case is about one thing.
  const results = band
    ? scored.map((r) => (r.day === DAY ? { ...r, band } : r.day === addDays(DAY, -1) ? { ...r, band: 'maintain' as const } : r))
    : scored;
  const plan = dailyPlan({
    today: DAY,
    history: days,
    results,
    sessions: [],
    profile: runner,
    prefs: { ...DEFAULT_PREFS, onSkippedWorkout: onSkipped },
    sleepNeedMin: DEFAULT_SETTINGS.sleepNeedMin,
    now: NOW,
  });
  const directive = coach(days, results, DEFAULT_SETTINGS);
  const result = results.find((r) => r.day === DAY) ?? null;
  return { plan, directive, result, call: coachCall({ plan, result, directive, nights: nightsIn(days, DAY), onSkipped }) };
}

describe('what the Coach tab says about today', () => {
  it('does not say to go hard on a day the plan holds back after a skipped one', () => {
    const { plan, directive, call } = tab({ band: 'push', onSkipped: 'adjust' });
    // The two halves that disagreed: the plan is moderate, the directive is the band's.
    expect(plan.session.title).toBe('Easy run, 30 minutes');
    expect(directive.call).toBe('Go hard today.');
    expect(call).toMatchObject({
      kind: 'call',
      sentence: null,
      session: 'Easy run, 30 minutes',
      note: expect.stringMatching(/stays moderate/),
    });
    expect(JSON.stringify(call)).not.toMatch(/go hard|hardest session/i);
  });

  it('says to go hard when the plan does too', () => {
    expect(tab({ band: 'push' }).call).toMatchObject({
      kind: 'call',
      sentence: 'Go hard today.',
      session: 'Quality run, 45 minutes',
    });
    expect(tab({ band: 'push', onSkipped: 'push' }).call).toMatchObject({
      sentence: 'Go hard today.',
      session: 'Quality run, 45 minutes',
      note: expect.stringMatching(/moves to today/),
    });
  });

  it.each(['push', 'maintain', 'recover'] as const)('names the session of the plan on a %s day, never another', (band) => {
    const { plan, directive, call } = tab({ band });
    expect(call).toMatchObject({ kind: 'call', detail: plan.session.detail, lines: directive.lines });
    expect(call.kind === 'call' && call.session.startsWith(plan.session.title)).toBe(true);
    // The band's own advice ("A 20-30 minute walk is the ceiling") is not the plan, and is left out.
    expect(JSON.stringify(call)).not.toContain(directive.training);
  });

  it('gives a length to a session whose name has none', () => {
    const days = tab({ band: 'maintain' });
    const lift = { ...days.plan, session: { ...days.plan.session, title: 'Steady lift', minutes: 45 } };
    expect(coachCall({ ...days, plan: lift, nights: 30, onSkipped: null })).toMatchObject({ session: 'Steady lift, 45 minutes' });
  });

  it('in the first week says how many nights are in, with or without a score', () => {
    const early = tab({ nights: 3 });
    expect(early.call).toEqual({ kind: 'learning', nights: 3, needed: MIN_BASELINE_DAYS });
    // A score from sleep alone can exist this early. Today shows none, so the tab has no call either.
    const scored = early.result && { ...early.result, score: 71, band: 'maintain' as const };
    expect(coachCall({ ...early, result: scored, nights: 3, onSkipped: null })).toEqual({
      kind: 'learning',
      nights: 3,
      needed: 7,
    });
  });

  it('has no call without a score for today', () => {
    const day = tab({ band: 'maintain' });
    expect(coachCall({ ...day, result: null, nights: 30, onSkipped: null })).toEqual({ kind: 'none' });
    expect(coachCall({ ...day, result: day.result && { ...day.result, score: null }, nights: 30, onSkipped: null })).toEqual({
      kind: 'none',
    });
    expect(coachCall({ ...day, directive: null, nights: 30, onSkipped: null })).toEqual({ kind: 'none' });
  });
});
