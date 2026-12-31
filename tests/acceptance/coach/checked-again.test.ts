import { DEFAULT_COACH } from '@/contracts/entities/coach';
import type { BodyOf } from '@/contracts/records';
import { limitFoodTarget } from '@/domain/safety';

import { setClock } from '../data/app';

import { agreesTo, cardFor, proposed, type Change } from './coach-cards';
import { putAway, withCoach, type CoachPhone } from './coach-phone';
import { bodyOf, knows, somebody, SOMEBODY } from './coach-somebody';

/**
 * A card can wait. What was safe when the coach proposed it may not be so any more when it is held: somebody is pregnant, or
 * weighs something else. So the phone asks the limits of `@/domain/safety` again at that moment (docs/GUARDRAILS.md, section 5),
 * as it does before it puts an older goal or target back.
 */
const LOSE = cardFor('c-goal', 'propose_goal', { direction: 'lose', landKg: 78, pacePct: 0.5 });
const HOLD = cardFor('c-hold', 'propose_goal', { direction: 'maintain', landKg: null, pacePct: null });
const eat = (kcal: number) => cardFor('c-target', 'propose_food_target', { kcal, proteinG: 150, why: 'You asked for less.' });

let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
  await knows(phone, somebody());
});
afterEach(putAway);

type Patch = Partial<BodyOf<'profile'>>;
const PREGNANT: Patch = { noLossTargets: true };
const changes = (patch: Patch) => phone.does({ type: 'profile', patch });
const nextDay = async () => {
  setClock('2026-12-31T09:00:00.000Z');
  await phone.open();
  await phone.in((chat) => chat.open());
};
const goals = () =>
  phone
    .holds('goal')
    .filter((g) => g.endedOn === null)
    .map((g) => g.direction);
const kcal = () => phone.holds('target').map((t) => t.kcal);

/** Held, nothing is done, and the card says why. */
const expectRefused = async (card: Change, why: RegExp) => {
  const before = phone.plan;
  await agreesTo(phone, card);
  expect(phone.plan).toEqual(before);
  const { done, said } = phone.card(card.id);
  expect(done).toBe(false);
  expect(said).toMatch(why);
  expect(said).toMatch(/nothing changed/i);
};

describe('a card that waited a day', () => {
  it('[COACH-013] is still good when nothing about the person changed', async () => {
    await proposed(phone, LOSE, eat(2300));
    await nextDay();
    await agreesTo(phone, LOSE);
    await agreesTo(phone, eat(2300));
    expect([goals(), kcal()]).toEqual([['lose'], [2300]]);
  });

  it('[SAFE-002] a goal to lose is not set for somebody who has switched on Pregnant since', async () => {
    await proposed(phone, LOSE);
    await changes(PREGNANT);
    await nextDay();
    await expectRefused(LOSE, /pregnan|breastfe/i);
    expect(goals()).not.toContain('lose');
  });

  it('[SAFE-002] nor is a target under what they burn', async () => {
    await proposed(phone, eat(2300));
    await changes(PREGNANT);
    await nextDay();
    await expectRefused(eat(2300), /pregnan|breastfe/i);
  });

  it('[COACH-013] a target that is now under the least food is not set', async () => {
    expect(limitFoodTarget(bodyOf(), 1800).why).toBeNull();
    const heavier: Patch = { weightKg: 95 };
    expect(limitFoodTarget(bodyOf(heavier), 1800)).toMatchObject({ kcal: 1875, why: 'under_floor' });
    await proposed(phone, eat(1800));
    await changes(heavier);
    await nextDay();
    await expectRefused(eat(1800), /least|under|low/i);
  });

  it('[COACH-013] nor one that would now take off more than 1% a week', async () => {
    const before: Patch = { activity: 'high', weightKg: 70 };
    expect(limitFoodTarget(bodyOf(before), 1850).why).toBeNull();
    const after: Patch = { activity: 'high', weightKg: 84 };
    expect(limitFoodTarget(bodyOf(after), 1850)).toMatchObject({ kcal: 1900, why: 'too_fast' });
    await changes(before);
    await proposed(phone, eat(1850));
    await changes(after);
    await nextDay();
    await expectRefused(eat(1850), /1\s?%|fast/i);
  });

  it('[COACH-013] nor any target for somebody whose weight is no longer there to work out the least from', async () => {
    await proposed(phone, eat(2300));
    await changes({ weightKg: null });
    await nextDay();
    await expectRefused(eat(2300), /weight/i);
  });
});

describe('without a day in between', () => {
  it('[SAFE-002] a change that needs no yes is checked by the phone too', async () => {
    const prefs = { ...DEFAULT_COACH, enabled: true, may: { ...DEFAULT_COACH.may, foodTarget: 'tell' as const } };
    await knows(phone, somebody(PREGNANT), ['coach_prefs', 'coach_prefs', prefs]);
    await proposed(phone, { ...eat(2300), permission: 'tell' });
    expect(kcal()).toEqual([]);
    expect(phone.sees.messages.some((m) => m.card?.done)).toBe(false);
  });
});

describe('putting an older one back', () => {
  const OLD: BodyOf<'goal'> = {
    id: 'g-old',
    direction: 'lose',
    startedOn: '2026-11-02',
    endedOn: null,
    startWeightKg: 84,
    landKg: { low: 77, high: 79 },
    pace: { low: 0.4, high: 0.6 },
    watch: ['weight'],
    holds: true,
    better: [],
  };

  it('[COACH-010] brings back a goal to lose, as long as it is safe', async () => {
    await knows(phone, ['goal', OLD.id, OLD]);
    await proposed(phone, HOLD);
    await agreesTo(phone, HOLD);
    expect(goals()).toEqual(['maintain']);
    await phone.in((chat) => chat.putBack(HOLD.id));
    expect(phone.holds('goal')).toEqual([OLD]);
  });

  it('[SAFE-002] does not bring it back for somebody who has switched on Pregnant since', async () => {
    await knows(phone, ['goal', OLD.id, OLD]);
    await proposed(phone, HOLD);
    await agreesTo(phone, HOLD);
    await changes(PREGNANT);
    await nextDay();
    await phone.in((chat) => chat.putBack(HOLD.id));
    expect(goals()).not.toContain('lose');
    expect(phone.card(HOLD.id).said).toMatch(/pregnan|breastfe/i);
  });

  it('[SAFE-002] nor a food target that is too low now', async () => {
    const body = bodyOf();
    const low: BodyOf<'target'> = {
      from: '2026-11-02',
      kcal: 2100,
      proteinG: 150,
      carbsG: 233,
      fatG: 63,
      adjustKcal: 0,
      basis: { sex: SOMEBODY.sex, restingKcal: body.restingKcal },
    };
    expect(limitFoodTarget(body, low.kcal).why).toBeNull();
    await knows(phone, ['target', 'target', low]);
    await proposed(phone, eat(2600));
    await agreesTo(phone, eat(2600));
    await changes(PREGNANT);
    await nextDay();
    await phone.in((chat) => chat.putBack('c-target'));
    expect(kcal()).not.toContain(2100);
  });
});
