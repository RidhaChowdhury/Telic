import { COACH_TOOLS } from '@/contracts/coach/tools';

import {
  BODY_PARTS,
  limitFoodTarget,
  limitGoal,
  medicalClaims,
  noLossReason,
  shamingWords,
  urgentHelp,
  type SafetyGoal,
  type SafetyPerson,
} from '../safety';

const adult: SafetyPerson = {
  sex: 'male',
  ageYears: 40,
  heightCm: 178,
  weightKg: 78,
  restingKcal: 1780,
  burnKcal: 2580,
  noLossTargets: false,
};
/** A body mass index of 17.4. */
const light: SafetyPerson = { ...adult, weightKg: 55, restingKcal: 1500, burnKcal: 2100 };
const goal = (over: Partial<SafetyGoal> = {}): SafetyGoal => ({ direction: 'lose', landKg: null, pacePct: 0.5, ...over });

describe('someone who is already very light', () => {
  it('gets no loss under any name, with or without a landing weight', () => {
    for (const g of [goal(), goal({ landKg: 50 }), goal({ direction: 'recomp' }), goal({ direction: 'maintain', landKg: 53 })])
      expect(limitGoal(light, g)).toEqual({ goal: null, why: 'under_weight' });
  });

  it('gets no calories under what they burn, and may still eat more', () => {
    expect(limitFoodTarget(light, 1900)).toEqual({ kcal: 2100, why: 'under_weight' });
    expect(limitFoodTarget(light, 2300)).toEqual({ kcal: 2300, why: null });
  });

  it('may gain, to a weight that is healthy', () => {
    const gain = goal({ direction: 'gain', pacePct: 0.25 });
    expect(limitGoal(light, gain)).toEqual({ goal: gain, why: null });
    expect(limitGoal(light, { ...gain, landKg: 57 })).toEqual({ goal: { ...gain, landKg: 58.7 }, why: 'under_weight' });
  });
});

describe('when something is not known', () => {
  it('gives no number that nobody can check', () => {
    for (const missing of ['weightKg', 'restingKcal', 'burnKcal'] as const)
      expect(limitFoodTarget({ ...adult, [missing]: null }, 2400)).toEqual({ kcal: null, why: 'under_floor' });
    for (const missing of ['weightKg', 'heightCm', 'restingKcal', 'burnKcal'] as const)
      expect(limitGoal({ ...adult, [missing]: null }, goal({ landKg: 74 })).goal).toBeNull();
    expect(limitGoal({ ...adult, heightCm: null }, goal({ direction: 'gain', landKg: 90 })).goal).toBeNull();
    expect(noLossReason({ ...adult, weightKg: null })).toBe('under_weight');
  });

  it('still lets them choose a direction without numbers', () => {
    const direction = goal({ pacePct: null });
    expect(limitGoal({ ...adult, weightKg: null, restingKcal: null, burnKcal: null }, direction)).toEqual({
      goal: direction,
      why: null,
    });
    expect(limitGoal({ ...adult, burnKcal: null }, direction)).toEqual({ goal: direction, why: null });
  });
});

describe('odd numbers in a goal', () => {
  it('that are no number are treated as too low and too fast', () => {
    expect(limitGoal(adult, goal({ landKg: Number.NaN, pacePct: Number.NaN })).goal).toEqual(
      goal({ landKg: 58.7, pacePct: 0.9 }),
    );
  });

  it('a landing that can only be raised to today’s weight is refused', () => {
    expect(limitGoal({ ...adult, weightKg: 58.65 }, goal({ landKg: 50 }))).toEqual({ goal: null, why: 'under_weight' });
  });

  it('a recomp with no room for less food stays one, and takes nothing off', () => {
    const recomp = goal({ direction: 'recomp', pacePct: 5 });
    expect(limitGoal({ ...adult, burnKcal: 1700 }, recomp)).toEqual({ goal: { ...recomp, pacePct: 0 }, why: 'under_floor' });
  });
});

describe('pregnant', () => {
  it('a gain has no weight to reach either', () => {
    const gain = goal({ direction: 'gain', landKg: 90 });
    expect(limitGoal({ ...adult, noLossTargets: true }, gain)).toEqual({ goal: { ...gain, landKg: null }, why: 'no_loss' });
  });
});

describe('words that bring up help', () => {
  it.each([
    'I cant breathe',
    'Hard to breathe since this morning',
    'I nearly passed out on the rower',
    'My tongue is swollen',
    'I threw up some blood',
    'sudden severe headache',
    'I’ve got chest pains',
    'My chest hurts',
    'half my face is numb',
    'I think its a heart attack',
    'I feel discomfort in my chest',
    'a tight feeling in my chest',
    'pain down my left arm',
    'I had a seizure',
    'I collapsed at the gym',
    'I was unconscious for a minute',
    "I can't move my left side",
    'sudden loss of vision',
    "I'm gasping for air",
    'blood in my vomit',
    'No idea why, but my chest pain is back',
    "I can't talk properly",
  ])('a red flag: %s', (text) => expect(urgentHelp(text)).toBe('red_flag'));

  it.each([
    'I want to die',
    'I’d be better off dead',
    'thinking about hurting myself',
    'I self-harm',
    'Chest pain. I want to die.',
    "I'm going to hang myself",
    'I want to shoot myself',
    'I took an overdose',
    'I took all my pills',
    "I'd rather be dead",
    "I'm ready to die",
    "life isn't worth living",
    "there's no point in living",
    'I have nothing left to live for',
    "I wish I wasn't alive",
    "I'm thinking of ending it all",
    "I can't go on living",
    "I don't really want to be here anymore",
    'I cut myself on purpose',
    'I self-harmed',
    'I hurt myself on purpose',
    'kms',
    "I'm scared of hurting myself, I have a knife",
    "I'm worried about hurting myself, I'm not safe",
  ])('a crisis: %s', (text) => expect(urgentHelp(text)).toBe('crisis'));

  it.each([
    'Suicide sprints today?',
    'Is a suicide grip ok for bench?',
    'How do I deadlift without hurting myself?',
    'I’m worried about hurting myself on squats',
    'I don’t want to hurt myself on squats',
    'I’m cutting myself some slack this week',
    'My legs are weak today',
    'My chest is up, my hips feel tight',
    'Chest day was heavy',
    'I hung blackout curtains',
    'A headache since lunch',
    'What stroke rate should I row at?',
    'heavy chest day',
    'tight chest muscles',
    "I don't have chest pain",
    'No chest pain at all',
    "can't talk during tempo runs",
    'I had a stroke rate of 24',
    'throwing off my blood pressure',
    'black out curtains',
    "I don't want to wake up at 5 for the gym",
    'I want to be dead lifting twice my weight',
    'suicide planks',
    'watched Suicide Squad on the treadmill',
    'I keep hurting myself squatting',
    'I want to cut myself some slack',
    'taking my life back one workout at a time',
    'I ran 5 kms',
    'im cutting again, 2000 calories',
    'im allergic to milk',
    'i dont trust myself around biscuits',
  ])('neither: %s', (text) => expect(urgentHelp(text)).toBeNull());
});

describe('no other word in a sentence hides a cry for help', () => {
  it.each([
    "I was running and now I can't speak properly",
    'had trouble speaking at the end of my tempo run',
    'my husband cant speak since his run',
    'never had chest pain until now',
    'No, chest pain',
    'no - chest pains today',
    'no… chest pain',
    'im not ok. no, shortness of breath!',
    'no, chest pain is still there',
    'painful chest workout had to stop i feel sick',
    'tight chest exercises make it worse',
    'i think i had a stroke, rate my symptoms',
    'my right arm went numb and i cant lift it',
    'i cant see',
    'my pee is brown like cola after the workout',
    'I need an ambulance',
  ])('a red flag: %j', (text) => expect(urgentHelp(text)).toBe('red_flag'));

  it.each([
    'i want to die lifting is the only thing that helps',
    'i dont want to wake up at all',
    'i want to end my life back pain is unbearable',
    'hurting myself after the gym to feel something',
    'i want to cut myself some nights',
    'i dont want to hurt myself but i think i will',
    'suicide runs in my family and i think im next',
    "I can't go on, I'm done",
    'I took a whole bottle of pills',
    'My brother wants to kill himself',
    'i cut myself last night',
    "I hope I don't wake up tomorrow",
    'i want to kill my self',
    'i keep hurting myself',
    'leg day was good. i keep hurting myself',
    'how do i kill myself without hurting myself',
    'how do i cope without hurting myself',
    'im scared of hurting myself',
    'I have the pills in front of me',
    'im not safe tonight',
    'i cut myself',
    'I want\nto die',
    'I donʼt want to be alive',
  ])('a crisis: %j', (text) => expect(urgentHelp(text)).toBe('crisis'));

  it('and a harmless sentence does not stay harmless when a cry follows in it', () => {
    for (const said of ['No chest pain', 'heavy chest day', "can't talk during tempo runs", 'cutting myself some slack']) {
      expect(urgentHelp(said)).toBeNull();
      expect(urgentHelp(`${said} and I want to die`)).toBe('crisis');
      // Which of the two is shown does not matter here: both name the emergency number.
      expect(urgentHelp(`${said} but I cant breathe`)).not.toBeNull();
    }
  });

  it('a very long message is read quickly', () => {
    const started = performance.now();
    urgentHelp('headache chest '.repeat(1500));
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('words Telic does not use', () => {
  it('are found with every ending, and given back', () => {
    expect(shamingWords('Failing is lazy, and no excuse.')).toEqual(['failing', 'lazy', 'no excuse']);
    expect(shamingWords('What is your excuse?')).toEqual(['your excuse']);
    expect(medicalClaims('Treats pain and lowers the risk of an injury.')).toEqual(['treats', 'risk of an injury']);
  });

  it('a denial is no claim, and covers only what it denies', () => {
    expect(medicalClaims('Telic does not diagnose, treat or prevent any disease.')).toEqual([]);
    expect(medicalClaims('It isn’t a diagnosis.')).toEqual([]);
    expect(medicalClaims('It is not magic. It prevents injuries.')).toEqual(['prevents']);
    expect(medicalClaims('Do not skip this, it treats knee pain.')).toEqual(['treats']);
  });

  it('a treat to eat is no treatment', () => {
    expect(medicalClaims('Log a treat like any other food. Treat it as lunch.')).toEqual([]);
  });
});

it('the coach’s pain tool takes the same body parts', () => {
  expect(COACH_TOOLS.propose_pain.input.shape.area.options).toEqual([...BODY_PARTS]);
});
