import { joinSession } from '../../../../../src/contracts/sessionParts';
import { pairSets, type AnySet } from '../pairSets';
import { splitWhole, type Before, type OneSet, type Session, type WholeWorkout } from '../workout';

const set = (weightKg: number | null, reps: number | null = 5, more: Partial<AnySet> = {}): AnySet => ({
  weightKg,
  reps,
  done: true,
  ...more,
});
type SentLift = WholeWorkout['exercises'][number];
/** Typed in by name. */
const typed = (name: string, ...sets: AnySet[]): SentLift => ({ name, sets });
const planned = (key: string, name: string, ...sets: AnySet[]) => ({ name, plan: { key }, sets }) as unknown as SentLift;
const workout = (...exercises: SentLift[]) => ({ id: 'w', exercises }) as unknown as WholeWorkout;

/** Sends one workout after the other, as the last build does, and keeps what the server would. */
function server() {
  let session: Session | null = null;
  let sets: readonly OneSet[] = [];
  let n = 0;
  const owners = new Map<string, string>([['of-another', 'other']]);
  const before = (): Before => ({
    session,
    sets,
    isNew: !session,
    ownerOf: (id) => owners.get(id) ?? null,
    random: () => `random-${n++}`,
  });
  return {
    send(...exercises: SentLift[]) {
      const out = splitWhole('w', workout(...exercises), before());
      for (const s of sets) owners.set(s.id, '');
      for (const s of out.sets) owners.set(s.id, 'w');
      ({ session, sets } = out);
      return {
        keys: out.session.exercises.map((e) => e.key),
        ids: out.session.exercises.map((e) => out.sets.filter((s) => s.exerciseKey === e.key).map((s) => s.id)),
        back: joinSession(out.session, out.sets).exercises.map((e) => ({ ...e, sets: e.sets.map(({ id: _, ...s }) => s) })),
      };
    },
  };
}

describe('which stored set a sent one is', () => {
  it.each<[string, AnySet[], AnySet[], (number | null)[]]>([
    ['the same ones', [set(60), set(80)], [set(60), set(80)], [0, 1]],
    ['one taken out of the middle', [set(60), set(80), set(90)], [set(60), set(90)], [0, 2]],
    ['one put in front', [set(60), set(80)], [set(40), set(60), set(80)], [null, 0, 1]],
    ['a weight corrected', [set(60), set(80), set(90)], [set(60), set(85), set(90)], [0, 1, 2]],
    [
      'one corrected all through, between two that did not change',
      [set(60), set(80, 5), set(90)],
      [set(60), set(12, 9), set(90)],
      [0, 1, 2],
    ],
    ['the first taken out and the last corrected', [set(60), set(80), set(90, 5)], [set(80), set(90, 6)], [1, 2]],
    ['one of three alike taken out', [set(80), set(80), set(80)], [set(80), set(80)], [0, 1]],
    ['one added at the end', [set(80)], [set(80), set(80)], [0, null]],
    ['none before', [], [set(80)], [null]],
    ['none left', [set(80)], [], []],
  ])('%s', (_, old, now, pairs) => {
    expect(pairSets(old, now)).toEqual(pairs);
  });
});

describe('a workout of the last build', () => {
  it('keeps the keys and ids of typed lifts that change places', () => {
    const s = server();
    s.send(typed('Press', set(80)), typed('Carry', set(null, 40)));
    expect(s.send(typed('Carry', set(null, 40)), typed('Press', set(80)))).toMatchObject({
      keys: ['x1', 'x0'],
      ids: [['w.x1.0'], ['w.x0.0']],
    });
  });

  it('keeps them when the name is corrected, or a set, and not when both are other', () => {
    const s = server();
    s.send(typed('Pres', set(80), set(85)));
    expect(s.send(typed('Press', set(80), set(85))).ids).toEqual([['w.x0.0', 'w.x0.1']]);
    expect(s.send(typed('Press', set(80), set(87.5))).ids).toEqual([['w.x0.0', 'w.x0.1']]);
    const { keys, ids } = s.send(typed('Row', set(40, 12)));
    expect(keys[0]).not.toBe('x0');
    expect(ids[0]).not.toContain('w.x0.0');
  });

  it('gives a lift that is there twice two keys, and each its own sets, whatever the order', () => {
    const s = server();
    const [a, b] = [planned('row', 'Row', set(50), set(52)), planned('row', 'Row', set(60))];
    const first = s.send(a, b);
    expect(first).toMatchObject({ keys: ['row', 'row~2'], ids: [['w.row.0', 'w.row.1'], ['w.row~2.0']], back: [a, b] });
    expect(s.send(b, a)).toMatchObject({ keys: ['row~2', 'row'], ids: [['w.row~2.0'], ['w.row.0', 'w.row.1']], back: [b, a] });
    expect(s.send(b)).toMatchObject({ keys: ['row~2'], back: [b] });
  });

  it('never gives the id of a deleted set to another', () => {
    const s = server();
    s.send(planned('row', 'Row', set(50), set(60)));
    s.send(planned('row', 'Row', set(50)));
    expect(s.send(planned('row', 'Row', set(50), set(99, 1))).ids).toEqual([['w.row.0', 'w.row.2']]);
  });

  it('takes an id that came along, but not a copy of one', () => {
    const s = server();
    s.send(planned('row', 'Row', set(50), set(60)));
    const { ids } = s.send(
      planned('row', 'Row', set(61, 9, { id: 'w.row.1' }), set(61, 9, { id: 'w.row.1' }), set(1, 1, { id: 'of-another' })),
    );
    expect(ids[0]![0]).toBe('w.row.1');
    expect(new Set(ids[0]).size).toBe(3);
    expect(ids[0]).not.toContain('of-another');
  });

  it('gives a set an id a record may have, also when the parts of it are long', () => {
    const { ids } = server().send(planned('k'.repeat(120), 'Row', set(50)), planned('two words', 'Row', set(50)));
    expect(ids[1]).toEqual(['w.two_words.0']);
    const long = splitWhole('s'.repeat(100), workout(planned('k'.repeat(120), 'Row', set(50))), {
      session: null,
      sets: [],
      isNew: true,
      ownerOf: () => null,
      random: () => 'random',
    });
    expect(long.sets[0]!.id).toBe('random');
  });
});
