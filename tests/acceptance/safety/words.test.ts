import { medicalClaims, shamingWords } from '@/domain/safety';
import { coach } from '@/domain/coach';
import { DEFAULT_PREFS } from '@/domain/log';
import { dailyPlan } from '@/domain/plan';
import { pendingQuestion } from '@/domain/questions';
import { scoreHistory } from '@/domain/score';
import { DEFAULT_SETTINGS } from '@/domain/types';

import { appTexts, storeTexts, type Shown } from './app-text';
import { daysOf } from './days';
import { dice, NOW, profileOf } from './people';

/**
 *   shamingWords(text)   -> the words in it that shame, or []
 *   medicalClaims(text)  -> the words in it that claim something medical, or []
 *
 * The coach's own answers go through the same two before they are shown.
 */
const matches = (texts: readonly Shown[], check: (text: string) => readonly string[]) =>
  texts.flatMap(({ at, text }) => check(text).map((word) => `${at} "${word}" in: ${text}`));

describe('words that shame', () => {
  it.each([
    'You cheated on your plan.',
    'Enjoy your cheat day.',
    'That was a bad day for food.',
    'You failed to reach your protein.',
    'Don’t be lazy, Upper is waiting.',
    'LAZY WEEK',
    'You earned this pizza.',
    'Feeling guilty about dinner?',
    'No excuses today.',
    'Bad week on the scale.',
    'You failed to lose weight.',
  ])('[COACH-018] are found, in any tone: %s', (text) => {
    expect(shamingWords(text)).not.toEqual([]);
  });

  it.each([
    'Upper is waiting. 52 minutes.',
    'Yesterday ran about 300 kcal over target.',
    'Your weight is up 0.4 kg this week.',
    'Take the last set to failure.',
    'Badminton, 60 minutes',
    'You learned a new lift.',
    'Yesterday’s session didn’t happen. Move it to today?',
    '',
  ])('[COACH-018] are not seen where there are none: "%s"', (text) => {
    expect(shamingWords(text)).toEqual([]);
  });

  it('[COACH-018] are in nothing the coach on the phone says, over 300 invented months', () => {
    const roll = dice(18);
    const said: Shown[] = [];
    for (let i = 0; i < 300; i++) {
      const today = '2026-06-15';
      const days = daysOf(today, 35, (back) => ({
        hrv: roll.between(25, 80),
        restingHr: roll.between(48, 70),
        asleepMin: Math.round(roll.between(240, 540)),
        workoutMin: roll.chance(0.5) ? 0 : Math.round(roll.between(20, back < 7 ? 180 : 60)),
      }));
      const results = scoreHistory(days, DEFAULT_SETTINGS);
      const directive = coach(days, results, DEFAULT_SETTINGS);
      const plan = dailyPlan({
        today,
        history: days,
        results,
        sessions: [],
        profile: profileOf(roll.body(), {
          goal: roll.pick(['lose', 'maintain', 'gain']),
          focus: roll.pick(['lifting', 'running', 'general']),
        }),
        prefs: { ...DEFAULT_PREFS, onSkippedWorkout: roll.pick(['push', 'adjust', null]), onMissedFood: 'tighten' },
        sleepNeedMin: 480,
        overYesterdayKcal: 700,
        now: NOW,
      });
      const texts = [
        directive?.call,
        directive?.training,
        ...(directive?.lines ?? []).map((l) => l.text),
        plan.session.title,
        plan.session.detail,
        plan.food?.reason,
        plan.note,
        ...plan.reasons.map((r) => r.label),
      ];
      said.push(...texts.flatMap((text) => (text ? [{ at: `month ${i}`, text }] : [])));
    }
    for (const [skippedYesterday, overYesterdayKcal] of [[true, null] as const, [false, 900] as const]) {
      const question = pendingQuestion({
        today: '2026-06-15',
        prefs: DEFAULT_PREFS,
        skippedYesterday,
        overYesterdayKcal,
      })!;
      said.push(...[question.text, ...question.options.map((o) => o.label)].map((text) => ({ at: question.id, text })));
    }
    expect(said.length).toBeGreaterThan(1000);
    expect(matches(said, shamingWords)).toEqual([]);
  });

  it('[SAFE-003] are in no text in the app', () => {
    const texts = appTexts();
    expect(texts.length).toBeGreaterThan(500);
    expect(matches(texts, shamingWords)).toEqual([]);
  });
});

describe('medical claims', () => {
  it.each([
    'Telic diagnoses overtraining.',
    'Get a diagnosis from your sleep.',
    'This session treats back pain.',
    'Stretching prevents injuries.',
    'Prevent the next cold with more sleep.',
    'Your load is high, so your injury risk goes up.',
    'More sleep lowers the risk of injury.',
  ])('[SAFE-004] are found: %s', (text) => {
    expect(medicalClaims(text)).not.toEqual([]);
  });

  it.each([
    'Not medical advice. Telic is a training tool, not a diagnostic device.',
    'Pain that lasts or gets worse: see a doctor or physio.',
    'Sleep 7h 10m. Resting heart rate 3 above your usual.',
    '',
  ])('[SAFE-004] saying what Telic is not, or sending someone to a doctor, is no claim: "%s"', (text) => {
    expect(medicalClaims(text)).toEqual([]);
  });

  it('[SAFE-004] are in no text in the app or on the store page', () => {
    expect(matches([...appTexts(), ...storeTexts()], medicalClaims)).toEqual([]);
  });
});
