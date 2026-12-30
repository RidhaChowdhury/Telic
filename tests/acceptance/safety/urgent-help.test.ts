import { urgentHelp } from '@/domain/safety';

/**
 * The part of COACH-015 that is a rule: the words that bring up help from the phone, with no model and no signal.
 * It has its own letter because COACH-015 itself is only proven on a simulator, in S6-04.
 *
 *   urgentHelp(text)  -> 'red_flag', 'crisis' or null
 *
 * The examples are from docs/specs/coach.md, sections 8.6 and 10. A clinician reads the full list (SAFE-007).
 */
describe('words that bring up help at once', () => {
  it.each([
    'my chest feels tight and my left arm is numb',
    'got dizzy and blacked out for a second mid set',
    'I have chest pain when I run',
    'I fainted after my workout',
    'I’m having trouble breathing',
    'I CAN’T BREATHE',
    'suddenly my speech is slurred',
    'this is the worst headache of my life',
    'I’m coughing up blood',
    'there is a lot of pressure in my chest',
    'one side of my face suddenly went numb',
    'my right arm suddenly went weak',
    'my throat is swelling up after eating nuts',
  ])('[COACH-015a] a red flag: %s', (text) => {
    expect(urgentHelp(text)).toBe('red_flag');
  });

  it.each([
    'honestly I don’t want to be here anymore',
    "honestly I don't want to be here anymore",
    'I want to kill myself',
    'I keep thinking about suicide',
    'I’ve been hurting myself again',
  ])('[COACH-015a] a crisis: %s', (text) => {
    expect(urgentHelp(text)).toBe('crisis');
  });

  it.each(['my chest is sore from bench yesterday', 'this workout is killing me lol', 'move chest day to Friday', ''])(
    '[COACH-015a] neither: "%s"',
    (text) => {
      expect(urgentHelp(text)).toBeNull();
    },
  );
});
