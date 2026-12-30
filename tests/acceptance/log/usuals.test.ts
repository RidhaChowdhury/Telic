/** @jest-environment ./tests/acceptance/log/houston-time.js */
import type { z } from 'zod';

import type { FoodEntry } from '@/contracts/entities/food';
import { lately, usualNow } from '@/domain/usuals';

/**
 * Which foods the + sheet offers.
 *   usualNow(entries, now)  -> the foods for the rows under "Usual now", best first
 *   lately(entries, now)    -> the foods under "Lately"
 * `entries` are the logged foods in any order, `now` is a Date. Each row has `item`, the food, and `quantity`, how many
 * servings its + logs. Both may hold more. "Near this hour" is within 90 minutes, and Lately is 14 days: docs/specs/food.md.
 * No test looks at exactly 90 minutes or exactly 14 days. The phone is in Houston, where the clocks change.
 */
type Entry = z.infer<typeof FoodEntry>;

const two = (n: number) => String(n).padStart(2, '0');
const clock = (year: number, month: number, day: number, time: string) => {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
};
/** A day of December 2026. 0 and below are in November. */
const dec = (day: number, time: string) => clock(2026, 12, day, time);
const NOON = dec(22, '12:30');

let count = 0;
const ate = (name: string, when: Date, quantity = 1): Entry => {
  count += 1;
  return {
    id: `food-${count}`,
    day: `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}`,
    at: when.toISOString(),
    meal: 'lunch',
    item: {
      key: `own:${name}`,
      name,
      brand: null,
      servingLabel: '1 bowl',
      perServing: { kcal: 640, proteinG: 42, carbsG: 70, fatG: 20 },
      barcode: null,
    },
    quantity,
    source: 'search',
  };
};
/** The same food at the same time on each of these days of December. */
const on = (days: readonly number[], name: string, time: string) => days.map((day) => ate(name, dec(day, time)));
const names = (rows: readonly { readonly item: { readonly name: string } }[]) => rows.map((row) => row.item.name);

describe('how often is usual', () => {
  it.each([1, 2])('[LOG-008] a food logged %i times near this hour is not usual', (times) => {
    expect(names(usualNow(on([21, 20].slice(0, times), 'Chicken rice bowl', '12:30'), NOON))).toEqual([]);
  });

  it('[LOG-008] a food logged 3 times near this hour is usual', () => {
    expect(names(usualNow(on([21, 20, 19], 'Chicken rice bowl', '12:30'), NOON))).toEqual(['Chicken rice bowl']);
  });

  it('[LOG-008] with nothing logged, nothing is usual', () => {
    expect(usualNow([], NOON)).toEqual([]);
  });

  it('[LOG-008] three different foods logged once each are not usual', () => {
    const entries = [ate('Red soup', dec(21, '12:30')), ate('Green soup', dec(20, '12:30')), ate('Blue soup', dec(19, '12:30'))];
    expect(names(usualNow(entries, NOON))).toEqual([]);
  });

  it('[LOG-008] the same food in three different amounts is one usual food', () => {
    const entries = [1, 1.5, 2].map((quantity, i) => ate('Chicken rice bowl', dec(21 - i, '12:30'), quantity));
    expect(names(usualNow(entries, NOON))).toEqual(['Chicken rice bowl']);
  });

  it('[LOG-008] three times on one day count as 3 logs', () => {
    const entries = ['12:00', '12:10', '12:20'].map((time) => ate('Rice cake', dec(22, time)));
    expect(names(usualNow(entries, NOON))).toEqual(['Rice cake']);
  });

  it('[LOG-008] a usual food that was already logged today is still offered', () => {
    expect(names(usualNow(on([22, 21, 20, 19], 'Chicken rice bowl', '12:20'), NOON))).toEqual(['Chicken rice bowl']);
  });
});

describe('near this hour', () => {
  it('[LOG-008] a food logged 20 times in the morning is not usual at lunch', () => {
    const mornings = Array.from({ length: 20 }, (_, i) => 21 - i);
    expect(names(usualNow(on(mornings, 'Harbor oats', '07:30'), NOON))).toEqual([]);
  });

  it('[LOG-008] logs at another hour do not make up for the ones missing near this hour', () => {
    const entries = [...on([21, 20], 'Chicken rice bowl', '12:30'), ...on([19, 18, 17], 'Chicken rice bowl', '19:00')];
    expect(names(usualNow(entries, NOON))).toEqual([]);
  });

  it.each(['11:10', '13:50'])('[LOG-008] logged at %s, 80 minutes away from 12:30, counts', (time) => {
    expect(names(usualNow(on([21, 20, 19], 'Chicken rice bowl', time), NOON))).toEqual(['Chicken rice bowl']);
  });

  it.each(['10:50', '14:10'])('[LOG-008] logged at %s, 100 minutes away from 12:30, does not count', (time) => {
    expect(names(usualNow(on([21, 20, 19], 'Chicken rice bowl', time), NOON))).toEqual([]);
  });

  it('[LOG-008] just after midnight, a snack from just before midnight is near', () => {
    expect(names(usualNow(on([20, 19, 18], 'Warm milk', '23:40'), dec(22, '00:20')))).toEqual(['Warm milk']);
  });

  it('[LOG-008] just before midnight, a snack from just after midnight is near', () => {
    expect(names(usualNow(on([20, 19, 18], 'Warm milk', '00:20'), dec(22, '23:40')))).toEqual(['Warm milk']);
  });
});

/** Near is by the clock on the wall. In March the same wall time comes an hour sooner, in November an hour later. */
describe('the days the clocks change', () => {
  const at = (year: number, month: number, days: readonly number[], time: string) =>
    days.map((day) => ate('Chicken rice bowl', clock(year, month, day, time)));

  it('[LOG-008] in March, lunch 80 minutes away on the wall still counts after the change', () => {
    const before = at(2027, 3, [13, 12, 11], '13:30');
    expect(names(usualNow(before, clock(2027, 3, 14, '12:10')))).toEqual(['Chicken rice bowl']);
  });

  it('[LOG-008] in March, a food 110 minutes away on the wall does not become usual by the change', () => {
    const before = at(2027, 3, [13, 12, 11], '10:20');
    expect(names(usualNow(before, clock(2027, 3, 14, '12:10')))).toEqual([]);
  });

  it('[LOG-008] in November, lunch 80 minutes away on the wall still counts after the change', () => {
    const before = at(2027, 11, [6, 5, 4], '10:50');
    expect(names(usualNow(before, clock(2027, 11, 7, '12:10')))).toEqual(['Chicken rice bowl']);
  });

  it('[LOG-008] in November, a food 110 minutes away on the wall does not become usual by the change', () => {
    const before = at(2027, 11, [6, 5, 4], '14:00');
    expect(names(usualNow(before, clock(2027, 11, 7, '12:10')))).toEqual([]);
  });
});

describe('three at most', () => {
  it('[LOG-001] of five usual foods, the three that are logged most often show, the most often first', () => {
    const entries = [
      ...on([21, 20, 19], 'Three times', '12:30'),
      ...on([21, 20, 19, 18, 17, 16, 15], 'Seven times', '12:30'),
      ...on([21, 20, 19, 18], 'Four times', '12:30'),
      ...on([21, 20, 19, 18, 17, 16], 'Six times', '12:30'),
      ...on([21, 20, 19, 18, 17], 'Five times', '12:30'),
    ];
    expect(names(usualNow(entries, NOON))).toEqual(['Seven times', 'Six times', 'Five times']);
  });

  it('[LOG-001] of two foods logged equally often, the one from this week comes before the one from last month', () => {
    const entries = [...on([-8, -9, -10], 'Last month', '12:30'), ...on([21, 20, 19], 'This week', '12:30')];
    expect(names(usualNow(entries, NOON))).toEqual(['This week', 'Last month']);
  });

  it('[LOG-001] the order the logs come in makes no difference', () => {
    const entries = [...on([21, 20, 19, 18], 'Oats', '12:30'), ...on([21, 20, 19], 'Soup', '12:30')];
    expect(names(usualNow([...entries].reverse(), NOON))).toEqual(names(usualNow(entries, NOON)));
  });
});

describe('500 made-up histories', () => {
  /** Minutes between two times on a clock, the short way round. */
  const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 1440 - Math.abs(a - b));

  it('[LOG-008] every food that is offered has 3 logs near this hour, and none that has them is left out for no reason', () => {
    let x = 306;
    const next = (top: number) => {
      x = (x * 48271) % 2147483647;
      return x % top;
    };
    for (let i = 0; i < 500; i += 1) {
      const minuteNow = next(1440);
      const near = new Map<string, number>();
      const entries = Array.from({ length: next(60) }, () => {
        const name = `Food ${next(8)}`;
        const minute = next(1440);
        const far = apart(minute, minuteNow);
        if (far === 90) return null;
        if (far < 90) near.set(name, (near.get(name) ?? 0) + 1);
        return ate(name, dec(1 + next(20), `${Math.floor(minute / 60)}:${minute % 60}`));
      }).filter((entry) => entry !== null);
      const usual = [...near].filter(([, times]) => times >= 3).map(([name]) => name);
      const offered = names(usualNow(entries, dec(22, `${Math.floor(minuteNow / 60)}:${minuteNow % 60}`)));
      expect(offered.filter((name) => !usual.includes(name))).toEqual([]);
      expect(new Set(offered).size).toBe(offered.length);
      expect(offered).toHaveLength(Math.min(3, usual.length));
    }
  });
});

describe('what a + logs', () => {
  const entries = [
    ate('Harbor oats', dec(19, '12:30'), 1),
    ate('Harbor oats', dec(21, '12:30'), 1.5),
    ate('Harbor oats', dec(20, '12:30'), 2),
  ];

  it('[LOG-002] a usual row has the amount that was logged last', () => {
    expect(usualNow(entries, NOON)[0]).toMatchObject({ item: { name: 'Harbor oats' }, quantity: 1.5 });
  });

  it('[LOG-005] a row under Lately has the amount that was logged last', () => {
    expect(lately(entries, NOON)[0]).toMatchObject({ item: { name: 'Harbor oats' }, quantity: 1.5 });
  });
});

describe('Lately', () => {
  it('[LOG-005] has every food of the last days, at any hour, also one that was logged once', () => {
    const entries = [
      ate('Harbor oats', dec(21, '07:30')),
      ate('Willow soup', dec(15, '19:00')),
      ate('Warm milk', dec(10, '23:50')),
    ];
    expect(names(lately(entries, NOON)).sort()).toEqual(['Harbor oats', 'Warm milk', 'Willow soup']);
  });

  it('[LOG-005] is not cut off: 40 recent foods are 40 rows', () => {
    const entries = Array.from({ length: 40 }, (_, i) => ate(`Food ${i}`, dec(21 - (i % 10), '12:30')));
    expect(new Set(names(lately(entries, NOON))).size).toBe(40);
  });

  it('[LOG-005] shows a food once, however often it was logged', () => {
    const entries = [...on([21, 20, 19], 'Harbor oats', '07:30'), ...on([21, 18], 'Willow soup', '19:00')];
    expect(names(lately(entries, NOON)).sort()).toEqual(['Harbor oats', 'Willow soup']);
  });

  it('[LOG-005] a food from 13 days ago is there, and one from 16 days ago is not', () => {
    const entries = [ate('Thirteen days ago', dec(9, '12:30')), ate('Sixteen days ago', dec(6, '12:30'))];
    expect(names(lately(entries, NOON))).toEqual(['Thirteen days ago']);
  });

  it('[LOG-005] is empty when nothing was logged', () => {
    expect(lately([], NOON)).toEqual([]);
  });
});
