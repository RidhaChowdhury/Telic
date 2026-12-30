import { changeSetting, foodNumbers, showsWeight } from '@/domain/settings';

/**
 * SET-014, the part of Settings: the one answer that every screen, the coach and the notifications ask for before they
 * show a number. That each of them asks is proven where it is built, not here. See docs/build/BLOCKED.md.
 */
const picked = (value: string) => foodNumbers(changeSetting({}, 'food.numbers', value));

describe('the food numbers that may be shown', () => {
  it('[SET-014] protein only leaves protein, and no calories', () => {
    expect(picked('protein_only')).toEqual(['proteinG']);
  });

  it('[SET-014] are calories and protein on a new install', () => {
    expect(foodNumbers({})).toEqual(['kcal', 'proteinG']);
  });

  it('[SET-014] are all four with all macros', () => {
    expect(picked('calories_and_all_macros')).toEqual(['kcal', 'proteinG', 'carbsG', 'fatG']);
  });

  it('[SET-014] stay without calories whatever else about food, energy or notifications is changed', () => {
    const others = {
      'food.count': 'eaten',
      'units.energy': 'kj',
      'food.health.read': true,
      'notif.food': true,
      'weight.hide': true,
    };
    expect(foodNumbers({ ...others, 'food.numbers': 'protein_only' })).toEqual(['proteinG']);
  });
});

describe('the number of a body weight', () => {
  it('[SET-014] may not be shown when weight is hidden', () => {
    expect(showsWeight(changeSetting({}, 'weight.hide', true))).toBe(false);
  });

  it('[SET-014] stays hidden whatever else about weight is changed', () => {
    const others = { 'weight.show': 'each_day', 'units.weight': 'kg', 'notif.weigh': true, 'food.numbers': 'protein_only' };
    expect(showsWeight({ ...others, 'weight.hide': true })).toBe(false);
  });

  it('[SET-014] is shown on a new install, and protein only does not hide it', () => {
    expect(showsWeight({})).toBe(true);
    expect(showsWeight({ 'food.numbers': 'protein_only' })).toBe(true);
  });
});
