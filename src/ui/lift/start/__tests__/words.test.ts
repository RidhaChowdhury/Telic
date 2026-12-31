import { planFor, type ExercisePlan } from '@/domain/lifting';

import { hurtText, nextLine, otherReasons, setsShown, setsSpoken, whenDay } from '../words';

const lift = (name: string, over: Partial<ExercisePlan> = {}): ExercisePlan => ({
  ...planFor(
    { id: name, name, liftType: 'compound', equipment: 'barbell', lowerBody: false, primaryMuscles: [], secondaryMuscles: [] },
    name,
  ),
  ...over,
});
const none = { hurts: null, trip: null, short: null, back: false };

describe('the words of Lift', () => {
  it('says sets and reps', () => {
    const bench = lift('Bench', { repMin: 6, repMax: 8 });
    expect([setsShown(bench, 4), setsSpoken(bench, 1)]).toEqual(['4 sets · 6 to 8', '1 set of 6 to 8 reps']);
    expect(setsSpoken(lift('Squat', { repMin: 5, repMax: 5 }), 3)).toBe('3 sets of 5 reps');
  });

  it('says when the next one is', () => {
    expect(['2026-12-31', '2027-01-02', '2027-01-05', '2027-01-06'].map((d) => whenDay(d, '2026-12-30'))).toEqual([
      'tomorrow',
      'Saturday',
      'Tuesday',
      'Wed, Jan 6',
    ]);
    expect(nextLine({ name: 'Lower', day: null }, '2026-12-30')).toBe('Next: Lower');
  });

  it('names what hurts, what is out for it, and the muscles nothing is left for', () => {
    expect(hurtText({ parts: ['shoulder'], out: [lift('Bench Press')], groups: ['chest'] })).toEqual({
      title: 'Your shoulder hurts',
      detail: 'Bench Press is out. No chest lift is left.',
    });
    expect(
      hurtText({ parts: ['shoulder', 'knee'], out: [lift('Bench'), lift('Dip'), lift('Squat')], groups: ['chest', 'legs'] }),
    ).toEqual({ title: 'Your shoulder and knee hurt', detail: 'Bench, Dip and Squat are out. No chest or leg lift is left.' });
    expect(hurtText({ parts: ['back'], out: [lift('Row')], groups: [] }).detail).toBe('Row is out.');
  });

  it('gives the other reasons', () => {
    expect(otherReasons(none)).toEqual([]);
    expect(
      otherReasons({
        ...none,
        trip: { hotel: false, swapped: [{ from: 'Bench', to: 'Push-Up' }], out: [lift('Pull-Up')], groups: ['back'] },
        short: { minutes: 20, out: [lift('Curl')], groups: [] },
        back: true,
      }),
    ).toEqual([
      'Away, without a gym. Push-Up for Bench. Pull-Up is out. No back lift is left.',
      'You have 20 minutes today. Curl is out.',
      'Your first week back, so fewer sets.',
    ]);
  });
});
