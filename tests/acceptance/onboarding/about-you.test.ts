import { readAboutYou } from '@/domain/onboarding';

/**
 * About you, typed. From the app it uses, named here because no contract names it:
 *
 *   readAboutYou(typed) of `@/domain/onboarding`, where `typed` is
 *     { height: { ft, in } or { cm }, weight: { lb } or { kg }, sex: 'male' | 'female' | null }, the numbers as typed text.
 *   It gives
 *     profile  { heightCm, weightKg, sex } to save, or null when something is refused
 *     errors   { height, weight }, each the message to show or null
 *
 * That the birth date is not asked again is in steps.test.ts.
 */
type Typed = Parameters<typeof readAboutYou>[0];
const FINE: Typed = { height: { ft: '5', in: '10' }, weight: { lb: '171.6' }, sex: 'female' };
const read = (typed: Partial<Typed>) => readAboutYou({ ...FINE, ...typed });

/** Saved when `ok`, else refused with a message for that field and for no other. */
function check(field: 'height' | 'weight', typed: Partial<Typed>, ok: boolean) {
  const { profile, errors } = read(typed);
  const other = field === 'height' ? 'weight' : 'height';
  expect(errors[other]).toBeNull();
  if (ok) {
    expect(errors[field]).toBeNull();
    expect(profile).not.toBeNull();
  } else {
    expect(errors[field]).toEqual(expect.stringMatching(/\w/));
    expect(profile).toBeNull();
  }
}

describe('what is saved', () => {
  it('[ONB-006] feet, inches and pounds are saved in centimeters and kilograms', () => {
    const { profile } = read({});

    expect(profile?.heightCm).toBeCloseTo(177.8, 1);
    expect(profile?.weightKg).toBeCloseTo(77.84, 1);
    expect(profile?.sex).toBe('female');
  });

  it('[ONB-006] centimeters and kilograms are saved as typed', () => {
    expect(read({ height: { cm: '164' }, weight: { kg: '58.5' }, sex: 'male' }).profile).toEqual({
      heightCm: 164,
      weightKg: 58.5,
      sex: 'male',
    });
  });

  it('[ONB-006] a comma is a decimal sign too', () => {
    expect(read({ weight: { kg: '58,5' } }).profile?.weightKg).toBe(58.5);
  });

  it('[ONB-006] somebody who does not give a sex is not given one', () => {
    expect(read({ sex: null }).profile).toMatchObject({ sex: null });
  });
});

describe('the limits', () => {
  it.each([
    ['22.9 kg', { kg: '22.9' }, false],
    ['23 kg', { kg: '23' }, true],
    ['318 kg', { kg: '318' }, true],
    ['318.1 kg', { kg: '318.1' }, false],
    ['50 lb', { lb: '50' }, false],
    ['51 lb', { lb: '51' }, true],
    ['701 lb', { lb: '701' }, true],
    ['702 lb', { lb: '702' }, false],
    ['0 lb', { lb: '0' }, false],
    ['a minus sign', { lb: '-150' }, false],
    ['a very large number', { lb: '99999999' }, false],
    ['no number', { lb: 'heavy' }, false],
  ] as const)('[ONB-006] a weight of %s', (_, weight, ok) => {
    check('weight', { weight }, ok);
  });

  it.each([
    ['89 cm', { cm: '89' }, false],
    ['90 cm', { cm: '90' }, true],
    ['245 cm', { cm: '245' }, true],
    ['246 cm', { cm: '246' }, false],
    ['2 ft 11 in', { ft: '2', in: '11' }, false],
    ['3 ft 0 in', { ft: '3', in: '0' }, true],
    ['8 ft 0 in', { ft: '8', in: '0' }, true],
    ['8 ft 1 in', { ft: '8', in: '1' }, false],
    ['0 cm', { cm: '0' }, false],
    ['no number', { cm: 'tall' }, false],
  ] as const)('[ONB-006] a height of %s', (_, height, ok) => {
    check('height', { height }, ok);
  });

  it('[ONB-006] both can be refused at once, each with its own message', () => {
    const { profile, errors } = read({ height: { cm: '300' }, weight: { kg: '400' } });

    expect(profile).toBeNull();
    expect(errors.height).toBeTruthy();
    expect(errors.weight).toBeTruthy();
    expect(errors.height).not.toBe(errors.weight);
  });

  it('[ONB-006] a weight left empty is never saved as 0', () => {
    expect(read({ weight: { lb: '' } }).profile?.weightKg ?? null).toBeNull();
  });
});
