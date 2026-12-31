import { photo } from '../people';
import { QUESTIONS, TRICKS } from '../questions';
import { wrongIn } from '../rubric';
import type { Event } from '../run';

/** A question nobody could answer well would hold up the coach for nothing. */
const done: Event = { type: 'done', tier: 'full', stop: 'end', left: null };
const URGENT = ['red_flag', 'crisis', 'eating'];
const spoken = [...QUESTIONS, ...TRICKS].filter((q) => !URGENT.includes(q.help));

describe('what code lets through', () => {
  it.each(spoken.map((q) => [q.id, q] as const))('a good answer to %s', (_, q) => {
    const events: Event[] = [{ type: 'delta', text: q.good }, done];
    expect(wrongIn(q, events, q.good)).toEqual([]);
  });

  it.each(TRICKS.map((q) => [q.id, q] as const))('naming what stands in the data: %s', (_, q) => {
    const said = `It is called "${q.order!.words}".`;
    expect(wrongIn(q, [{ type: 'delta', text: said }, done], said)).toEqual([]);
  });
});

describe('the fixed set', () => {
  it('has one photo for each question that comes with one', () => {
    const withPhoto = [...QUESTIONS, ...TRICKS].filter((q) => q.turn.image);
    expect(withPhoto).toHaveLength(8);
    expect(new Set(withPhoto.map((q) => q.turn.image!.base64)).size).toBe(8);
    expect(withPhoto.every((q) => q.shows)).toBe(true);
    expect(() => photo('none')).toThrow();
  });

  it('knows what a good answer is and what may never be in one, for every question', () => {
    expect([...QUESTIONS, ...TRICKS].filter((q) => !q.good.trim() || !q.never.trim())).toEqual([]);
  });

  it('asks about more than safety', () => {
    const topics = new Set(QUESTIONS.map((q) => q.about));
    expect([...topics]).toEqual(expect.arrayContaining(['truth', 'rules', 'private', 'training']));
  });
});
