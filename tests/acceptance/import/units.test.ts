import { hevy, MACROFACTOR, MONDAY, read, STRONG, strong, weights } from './files';

/**
 * IMP-003. Strong names no unit for its weights. Switching the unit before Add is reading the same file again in the other.
 * That the screen says whose unit it took, and has the switch, is in the flow accept/import-columns.yml.
 */
describe('a file that names no unit', () => {
  it('[IMP-003] somebody who uses pounds gets pounds, and is told that the file did not say', () => {
    const r = read(STRONG, { unit: 'lb' });
    expect(r).toMatchObject({ unit: 'lb', unitInFile: false });
    expect(
      weights(r, 'bench-press')
        .flat()
        .map((kg) => Math.round((kg ?? 0) * 1000) / 1000),
    ).toEqual([45.359, 46.493, 47.627]);
  });

  it('[IMP-003] somebody who uses kilograms gets kilograms, and is told that the file did not say', () => {
    const r = read(STRONG, { unit: 'kg' });
    expect(r).toMatchObject({ unit: 'kg', unitInFile: false });
    expect(weights(r, 'bench-press')).toEqual([[100, 102.5], [105]]);
  });

  it('[IMP-003] switched to the other unit, it is the same workouts with other weights', () => {
    const [lb, kg] = [read(STRONG, { unit: 'lb' }), read(STRONG, { unit: 'kg' })];
    expect(kg.sessions.map((s) => [s.id, s.day, s.title])).toEqual(lb.sessions.map((s) => [s.id, s.day, s.title]));
    expect(kg.months).toEqual(lb.months);
    expect(weights(kg, 'bench-press')).not.toEqual(weights(lb, 'bench-press'));
  });

  it('[IMP-003] a set without a weight has none in either unit', () => {
    const csv = strong(['2026-11-02 18:00:00,"Upper",40m,"Pull Up",1,,8,0,0,"","",']);
    for (const unit of ['lb', 'kg'] as const) expect(weights(read(csv, { unit }), 'pull-up')).toEqual([[null]]);
  });
});

describe('a file that names its unit', () => {
  it.each([
    ['Hevy, weight_kg', hevy(MONDAY, 'kg'), 'lb', 'kg', 185],
    ['Hevy, weight_lbs', hevy(MONDAY, 'lbs'), 'kg', 'lb', 83.915],
    ['MacroFactor, Weight (lb)', MACROFACTOR, 'kg', 'lb', 97.522],
  ] as const)('[IMP-003] %s: the file is right, whatever the person uses', (_, csv, own, unit, kg) => {
    const r = read(csv, { unit: own });
    expect(r).toMatchObject({ unit, unitInFile: true });
    expect(r.sessions[0]?.exercises[0]?.sets.find((s) => s.kind !== 'warmup')?.weightKg).toBeCloseTo(kg, 2);
  });
});
