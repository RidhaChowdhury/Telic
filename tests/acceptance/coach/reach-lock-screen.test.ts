import type { CoachPrefs } from '@/contracts/entities/coach';
import { medicalClaims, shamingWords } from '@/domain/safety';

import { ALL, goesOut, reach, situation, type Input, type Reason } from './reach';

/** What anybody who sees the phone can read. The name of the session is the person's own, so it is taken out again. */
function lockScreen(why: Reason, over: Partial<Input> = {}): string {
  const [notice, ...more] = goesOut([why], over);
  expect(more).toEqual([]);
  expect(notice).toMatchObject({ id: why.id, title: expect.stringMatching(/\S/), body: expect.any(String) });
  const text = `${notice!.title}\n${notice!.body}`;
  return why.session ? text.replaceAll(why.session, '') : text;
}
/** Every number in a text. A time on the clock is when, not how much. */
const figures = (text: string): readonly string[] => text.replace(/\b\d{1,2}:\d{2}\b/g, '').match(/\d+([.,]\d+)*/g) ?? [];

const TONES: readonly CoachPrefs['tone'][] = ['direct', 'plain', 'warm'];
const every = ALL.flatMap((r) => TONES.map((tone) => [r.why, tone, r] as const));

describe.each(every)('what is on the Lock Screen: %s, %s', (_, tone, why) => {
  const prefs = reach({}, { tone });

  it('[COACH-033] holds no number of what the coach says in the chat', () => {
    const said = figures(why.message);
    expect(said.length).toBeGreaterThan(0);
    expect(figures(lockScreen(why, { prefs })).filter((n) => said.includes(n))).toEqual([]);
  });

  it('[COACH-033] is the same whatever the coach has to say, so nobody can tell a good day from a bad one', () => {
    const others = [
      'Recovery 91. All four are over your usual. The session stays.',
      'Your left knee still hurts, and you slept 4h 05m.',
    ];
    for (const message of others) expect(lockScreen({ ...why, message }, { prefs })).toBe(lockScreen(why, { prefs }));
  });

  it('[COACH-033] names no measurement, illness or part of the body', () => {
    const health =
      /\b(hrv|heart|pulse|bpm|ms|kg|kilos?|lbs?|pounds?|kcal|calories?|sick|ill|illness|pains?|painful|hurts?|hurting|sore|injur\w*|shoulder|knee|doctor)\b/i;
    const hurting = situation({ kind: 'hurting', detail: ['shoulder'] });
    expect(lockScreen(why, { prefs, situations: [hurting] })).not.toMatch(health);
  });

  it('[COACH-033] with numbers switched off in Notifications, holds none at all', () => {
    expect(figures(lockScreen(why, { prefs, settings: { 'notif.numbers': false } }))).toEqual([]);
  });

  it('[COACH-033] with numbers switched off for the coach, holds none at all', () => {
    expect(figures(lockScreen(why, { prefs: { ...prefs, numbers: false } }))).toEqual([]);
  });

  it('[COACH-033] has no word that shames, and makes no medical claim', () => {
    const text = lockScreen(why, { prefs });
    expect([...shamingWords(text), ...medicalClaims(text)]).toEqual([]);
  });

  it('[COACH-033] does not hold up what the person did not do', () => {
    // Food that is not logged and a session that did not happen are no fault of anybody.
    expect(lockScreen(why, { prefs })).not.toMatch(
      /\b(missed|skipped|forgot\w*|behind|streak|slipp\w*|disappoint\w*|(have|did)(n['’]t| not))\b/i,
    );
  });
});
