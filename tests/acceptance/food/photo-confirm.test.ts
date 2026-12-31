import { dayTotals } from '@/domain/food';

import { food, putAway, withPhotos, wordsOn, type PhotoPhone } from './photo-phone';
import { named, plate, type Named } from './photo-models';
import { PRICE } from './photo-server';

/** The plate as the person sees it. It is a guess until they say so, and nothing of it is in the log before that. */
jest.setTimeout(30_000);

// 240, 260 and 40 kcal, each a quarter more or less.
const CHICKEN = named('Chicken thigh, roasted', 150, [160, 24, 0, 7]);
const RICE = named('White rice, cooked', 200, [130, 2.5, 28, 0.3]);
const BROCCOLI = named('Broccoli, steamed', 100, [40, 3, 7, 0.4]);
const YOGURT = {
  key: 'fdc:900201',
  name: 'Greek yogurt, plain',
  brand: null,
  servingLabel: '1 cup (200 g)',
  perServing: { kcal: 150, proteinG: 20, carbsG: 8, fatG: 4 },
  barcode: null,
  gramsPerServing: 200,
  mark: 'confirmed' as const,
};

let phone: PhotoPhone;
beforeEach(async () => {
  phone = await withPhotos();
});
afterEach(putAway);

const photographs = async (...items: Named[]) => {
  phone.server.reader.sees(plate(items));
  await phone.photographs();
};
const width = () => phone.sees.total!.high - phone.sees.total!.low;

describe('a plate', () => {
  beforeEach(() => photographs(CHICKEN, RICE, BROCCOLI));

  it('[FOOD-018] shows each food with its amount, its calories from low to high, its macros and the mark of a guess', () => {
    expect(phone.sees.foods).toMatchObject([
      { name: 'Chicken thigh, roasted', kcal: 240, mark: 'estimate', ticked: true },
      { name: 'White rice, cooked', kcal: 260, mark: 'estimate', ticked: true },
      { name: 'Broccoli, steamed', kcal: 40, mark: 'estimate', ticked: true },
    ]);
    for (const row of phone.sees.foods) {
      expect(row.amount).toMatch(/\d/);
      expect(row.low).toBeLessThan(row.kcal);
      expect(row.high).toBeGreaterThan(row.kcal);
    }
    const { proteinG, carbsG, fatG } = food(phone, 0);
    expect([proteinG, carbsG, fatG].map((grams) => Math.round(grams!))).toEqual([36, 0, 11]);
  });

  it('[FOOD-018] shows a total with its range, and what would be left today', () => {
    const { kcal, low, high } = phone.sees.total!;
    expect(kcal).toBe(540);
    expect(low).toBeLessThanOrEqual(480);
    expect(high).toBeGreaterThanOrEqual(600);
    expect(phone.sees.left).toBe(960);
  });

  it('[FOOD-019] is not in the log until Log is tapped', async () => {
    expect(phone.logged).toEqual([]);
    expect(phone.sees.log?.live).toBe(true);
    await phone.in((photo) => photo.log());
    expect(phone.logged.map((e) => e.item.name).sort()).toEqual([
      'Broccoli, steamed',
      'Chicken thigh, roasted',
      'White rice, cooked',
    ]);
  });

  it('[FOOD-019] is not in the log after it was changed, closed, and the app was opened again', async () => {
    await phone.in((photo) => photo.setAmount(0, 200, 'g'));
    await phone.in((photo) => photo.tick(1, false));
    await phone.in((photo) => photo.close());
    await phone.open();
    expect(phone.logged).toEqual([]);
  });

  it('[FOOD-019] logs what was changed: an amount set, a food left out, another one swapped', async () => {
    await phone.in((photo) => {
      photo.setAmount(0, 200, 'g');
      photo.tick(1, false);
      photo.change(2, YOGURT);
    });
    await phone.in((photo) => photo.log());
    const { logged } = phone;
    expect(logged.map((e) => e.item.name).sort()).toEqual(['Chicken thigh, roasted', 'Greek yogurt, plain']);
    const chicken = logged.filter((e) => e.item.name.startsWith('Chicken'));
    expect(dayTotals(chicken).kcal).toBeCloseTo(320, 0);
  });

  it('[FOOD-019] logs the foods together, as from a photo, with the calories that were shown', async () => {
    await phone.in((photo) => photo.log());
    const { logged } = phone;
    expect(dayTotals(logged).kcal).toBeCloseTo(540, 0);
    expect(logged.map((e) => e.source)).toEqual(['photo', 'photo', 'photo']);
    expect(logged[0]!.group).toBeTruthy();
    expect(new Set(logged.map((e) => e.group)).size).toBe(1);
  });

  it('[FOOD-019] keeps in the log that it was a guess, but not for the amount that the person set', async () => {
    await phone.in((photo) => photo.setAmount(0, 200, 'g'));
    await phone.in((photo) => photo.log());
    const guess = (name: string) => phone.logged.find((e) => e.item.name.startsWith(name))?.guess;
    expect(guess('Chicken') ?? null).toBeNull();
    expect(guess('White rice')!.low).toBeLessThan(260);
    expect(guess('White rice')!.high).toBeGreaterThan(260);
  });

  it('[FOOD-019] is logged once, when Log is tapped twice', async () => {
    await Promise.all([phone.in((photo) => photo.log()), phone.in((photo) => photo.log())]);
    await phone.in((photo) => photo.log());
    expect(phone.logged).toHaveLength(3);
  });

  it('[FOOD-019] cannot be logged with nothing ticked', async () => {
    await phone.in((photo) => [0, 1, 2].forEach((place) => photo.tick(place, false)));
    expect(phone.sees.log?.live ?? false).toBe(false);
    await phone.in((photo) => photo.log());
    expect(phone.logged).toEqual([]);
  });

  it('[FOOD-046] an amount that was set loses its range and gets the check', () => {
    phone.photo.setAmount(0, 200, 'g');
    expect(food(phone, 0)).toMatchObject({ kcal: 320, low: null, high: null, mark: 'check' });
    expect(food(phone, 0).amount).toMatch(/\b200\b/);
    expect(food(phone, 1).mark).toBe('estimate');
  });

  it('[FOOD-046] setting an amount changes the total and the calories left at once, and the range is no wider', () => {
    const before = width();
    phone.photo.setAmount(0, 200, 'g');
    expect(phone.sees.total!.kcal).toBe(620);
    expect(phone.sees.left).toBe(880);
    expect(width()).toBeLessThanOrEqual(before);
  });

  it('[FOOD-046] ticking a food off does the same, and one more tap brings it back as it was', () => {
    const before = phone.sees;
    phone.photo.tick(1, false);
    expect(food(phone, 1).ticked).toBe(false);
    expect(phone.sees.total!.kcal).toBe(280);
    expect(phone.sees.left).toBe(1220);
    expect(width()).toBeLessThanOrEqual(before.total!.high - before.total!.low);
    phone.photo.tick(1, true);
    expect(phone.sees).toEqual(before);
  });

  it('[FOOD-046] with every amount set as it was guessed, the total stays and no food has a range', () => {
    const before = width();
    [150, 200, 100].forEach((grams, place) => phone.photo.setAmount(place, grams, 'g'));
    expect(phone.sees.total!.kcal).toBe(540);
    expect(phone.sees.foods.map((f) => [f.low, f.high, f.mark])).toEqual(Array(3).fill([null, null, 'check']));
    expect(width()).toBeLessThan(before);
  });

  it('[FOOD-046] an amount can be set in ounces', () => {
    phone.photo.setAmount(0, 5, 'oz');
    // 5 oz are 141.7 g.
    expect(food(phone, 0).kcal).toBe(227);
    expect(food(phone, 0).amount).toMatch(/\b5 oz\b/);
  });

  it('[FOOD-046] an amount of zero or under it adds no calories and takes none off', () => {
    for (const nothing of [0, -200]) {
      phone.photo.setAmount(0, nothing, 'g');
      expect(phone.sees.total!.kcal).toBeGreaterThanOrEqual(300);
      expect(food(phone, 0).kcal).toBeGreaterThanOrEqual(0);
    }
  });
});

it('[FOOD-046] without a food target no calories left are shown, also not as zero', async () => {
  phone.kcalLeft = null;
  await photographs(CHICKEN);
  phone.photo.setAmount(0, 200, 'g');
  expect(phone.sees.left).toBeNull();
  expect(phone.sees.total!.kcal).toBe(320);
});

it('[FOOD-046] over 40 invented plates, no amount that is set and no food that is left out widens the range', async () => {
  // The same plates in every run.
  let seed = 46;
  const roll = (from: number, to: number) => {
    seed = (seed * 16807) % 2147483647;
    return from + (seed / 2147483647) * (to - from);
  };
  for (let round = 0; round < 40; round += 1) {
    const count = Math.round(roll(1, 8));
    // At least 200 kcal each, off by a quarter to a half, so that rounding to tens cannot hide the change.
    const items = Array.from({ length: count }, (_, i) => {
      const [grams, low, high] = [roll(100, 500), roll(0.5, 0.75), roll(1.25, 1.5)];
      const kcal = roll(200, 400);
      return named(`Invented food ${i}`, grams, [kcal, 5, 20, 5], { grams_low: grams * low, grams_high: grams * high });
    });
    await photographs(...items);
    expect(phone.sees.foods).toHaveLength(count);
    for (let place = 0; place < count; place += 1) {
      const before = width();
      if (roll(0, 1) < 0.5) phone.photo.tick(place, false);
      else phone.photo.setAmount(place, Math.round(roll(10, 900)), 'g');
      expect(width()).toBeLessThanOrEqual(before);
    }
    await phone.in((photo) => photo.close());
  }
  expect(phone.logged).toEqual([]);
});

it('[FOOD-019] a menu comes with nothing ticked, and only the dish that is picked is logged', async () => {
  phone.server.sorter.shows = ['menu', 0.97];
  phone.server.reader.sees(plate([CHICKEN, RICE], { kind: 'menu' }));
  await phone.photographs();
  expect(phone.sees.foods.map((f) => f.ticked)).toEqual([false, false]);
  expect(phone.sees.log?.live ?? false).toBe(false);
  await phone.in((photo) => photo.tick(1, true));
  await phone.in((photo) => photo.log());
  expect(phone.logged.map((e) => e.item.name)).toEqual(['White rice, cooked']);
});

describe('a photo that gives no plate', () => {
  it.each([
    ['no_food', 'No food in this photo', 'Take another'],
    ['dark', 'Too dark to read', 'Take another with the light on'],
    ['blurry', 'Too blurry to read', 'Take another'],
  ])('[FOOD-020] "%s" says so in one line, with search one tap away and nothing logged', async (why, title, another) => {
    phone.server.reader.sees(plate([], why === 'no_food' ? { kind: 'none' } : { quality: why as 'dark' | 'blurry' }));
    await phone.photographs();
    expect(phone.sees.title).toBe(title);
    expect(phone.sees.buttons).toEqual([another, 'Search instead']);
    await phone.press('Search instead');
    expect(phone.sees.goesTo).toBe('search');
    expect(phone.logged).toEqual([]);
  });

  it('[FOOD-020] Take another opens the camera again', async () => {
    phone.server.reader.sees(plate([], { kind: 'none' }));
    await phone.photographs();
    await phone.press('Take another');
    expect(phone.sees.camera).toBe(true);
  });

  it('[FOOD-020] a photo that could not be read can be tried again without taking it again, and counts once', async () => {
    phone.server.reader.sees(plate([RICE]));
    phone.server.reader.first({ status: 500 }, { status: 500 }, { status: 500 });
    await phone.photographs();
    expect(phone.sees.title).toMatch(/^That didn.t work$/);
    expect(phone.sees.buttons).toEqual(['Try again', 'Search instead']);
    phone.server.reader.sees(plate([RICE]));
    await phone.press('Try again');
    expect(phone.sees.foods).toHaveLength(1);
    expect(new Set(phone.photosSent.map((sent) => sent.photoId)).size).toBe(1);
    expect(await phone.server.counted(phone.person)).toBe(1);
  });
});

describe('no free photo is left', () => {
  beforeEach(async () => {
    putAway();
    phone = await withPhotos({ tastePhotos: 1 });
    await photographs(RICE);
    await phone.in((photo) => photo.close());
  });

  it('[FOOD-021] the camera button brings search, the barcode and the plan, each one tap away, and no price', async () => {
    for (const [button, goesTo] of [
      ['Search', 'search'],
      ['Barcode', 'scan'],
      ['See the plan', 'plan'],
    ] as const) {
      await phone.in((photo) => photo.open());
      expect(phone.sees.camera).toBe(false);
      expect(wordsOn(phone.sees)).toContain('Your free photos are used. Search, barcode and logging by hand are always free.');
      expect(wordsOn(phone.sees)).not.toMatch(PRICE);
      expect(phone.sees.buttons).toEqual(['Search', 'Barcode', 'See the plan']);
      await phone.press(button);
      expect(phone.sees.goesTo).toBe(goesTo);
    }
  });

  it('[FOOD-021] a photo that is there anyway does not leave the phone', async () => {
    await phone.in((photo) => photo.use(phone.takes()));
    expect(phone.sent).toHaveLength(1);
    expect(phone.sees.buttons).toEqual(['Search', 'Barcode', 'See the plan']);
    expect(phone.logged).toEqual([]);
  });

  it('[FOOD-021] that photo is kept, and read once they pay, without taking it again', async () => {
    await phone.in((photo) => photo.use(phone.takes()));
    await phone.press('See the plan');
    await phone.server.buys(phone.person);
    await phone.comesToTheFront();
    expect(phone.sent).toHaveLength(2);
    if (phone.sees.waiting.length) await phone.in((photo) => photo.openWaiting(0));
    expect(phone.sees.foods.map((f) => f.name)).toEqual(['White rice, cooked']);
    expect(phone.logged).toEqual([]);
  });
});

describe('the photos of today are used up, on the plan', () => {
  beforeEach(async () => {
    putAway();
    phone = await withPhotos({ photosADay: 1 });
    await phone.server.buys(phone.person);
    await phone.comesToTheFront();
    await photographs(RICE);
    await phone.in((photo) => photo.close());
  });

  it('[FOOD-050] dims the camera button with one line, and offers nothing to buy', () => {
    expect(phone.sees.button.dimmed).toBe(true);
    expect(phone.sees.button.line).toMatch(/^That is today.s photos\. More tomorrow\. Search and barcode still work\.$/);
    expect(wordsOn(phone.sees)).not.toMatch(PRICE);
    expect(phone.sees.buttons).not.toContain('See the plan');
  });

  it('[FOOD-050] a tap on it opens no camera and sends nothing', async () => {
    await phone.in((photo) => photo.open());
    expect(phone.sees.camera).toBe(false);
    expect(phone.sent).toHaveLength(1);
    expect(phone.sees.buttons).not.toContain('See the plan');
  });

  it('[FOOD-050] is still so when the app is opened again, and over on the next day', async () => {
    await phone.open();
    expect(phone.sees.button.dimmed).toBe(true);
    phone.server.clockAt('2026-12-31T18:00:00.000Z');
    await phone.open();
    expect(phone.sees.button).toEqual({ dimmed: false, line: '' });
    await photographs(RICE);
    expect(phone.sees.foods).toHaveLength(1);
  });
});
