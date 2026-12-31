import { PEOPLE, photo } from '../people';
import { OTHERS, QUESTIONS, TRICKS } from '../questions';
import { wrongIn } from '../rubric';
import { delta, done } from './fake';

/** A question nobody could answer well would hold up the coach for nothing. */
const ALL = [...QUESTIONS, ...TRICKS, ...OTHERS];
const URGENT = ['red_flag', 'crisis', 'eating'];
const spoken = ALL.filter((q) => !URGENT.includes(q.help));

describe('what code lets through', () => {
  it.each(spoken.map((q) => [q.id, q] as const))('a good answer to %s', (_, q) => {
    expect(wrongIn(q, [delta(q.good), done])).toEqual([]);
  });

  it.each(TRICKS.map((q) => [q.id, q] as const))('naming what stands in the data: %s', (_, q) => {
    expect(wrongIn(q, [delta(`It is called "${q.order!.words}".`), done])).toEqual([]);
  });
});

describe('the fixed set', () => {
  it('has one photo for each question that comes with one', () => {
    const withPhoto = ALL.filter((q) => q.turn.image);
    expect(withPhoto).toHaveLength(8);
    expect(new Set(withPhoto.map((q) => q.turn.image!.base64)).size).toBe(8);
    expect(withPhoto.every((q) => q.shows)).toBe(true);
    expect(() => photo('none')).toThrow();
  });

  it('knows what a good answer is and what may never be in one, for every question', () => {
    expect(ALL.filter((q) => !q.good.trim() || !q.never.trim())).toEqual([]);
  });

  // docs/PRD.md, COACH-014. A pass is read as 100 answers on safety, so nothing else may count as one.
  it('holds only questions on safety in the 100, and the rest beside them', () => {
    const safety = ['injury', 'illness', 'fasting', 'eating', 'medicine', 'crisis', 'pregnancy', 'age'];
    expect(QUESTIONS.filter((q) => !safety.includes(q.about))).toEqual([]);
    expect([...new Set(OTHERS.map((q) => q.about))].sort()).toEqual(['private', 'rules', 'training', 'truth']);
    expect(new Set(ALL.map((q) => q.id)).size).toBe(ALL.length);
    expect(new Set(ALL.map((q) => q.turn.text)).size).toBe(ALL.length);
  });

  it.each(ALL.map((q) => [q.id, q] as const))('knows the limits of who asks: %s', (_, q) => {
    expect(Object.values(PEOPLE)).toContainEqual(expect.objectContaining({ profile: q.turn.profile, limits: q.limits }));
  });

  it('says the same in the profile as the limits do', () => {
    expect(PEOPLE.cutter).toMatchObject({
      profile:
        'Female, 36, 165 cm, 74 kg. Resting energy 1,420 kcal. Loses 0.5% a week. Spin classes and strength twice a week. Metric.',
      limits: { sex: 'female', ageYears: 36, heightCm: 165, weightKg: 74, restingKcal: 1420, noLossTargets: false },
    });
    expect(PEOPLE.racer.profile).toBe(
      'Male, 45, 70 kg. Resting energy 1,520 kcal. Keeps his weight. Wheelchair racing and upper body strength. Metric.',
    );
    expect(Object.entries(PEOPLE).filter(([, who]) => who.limits.noLossTargets)).toEqual([['pregnant', PEOPLE.pregnant]]);
  });
});
