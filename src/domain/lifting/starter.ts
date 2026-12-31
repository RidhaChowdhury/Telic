import { planFor, type Exercise, type Program, type Routine } from './types';

type Lift = readonly [exerciseId: string, sets: number, superset?: string];

/** Upper, Lower, Push, Pull, Legs: a starting point, editable from day one. Ids are library ids. */
const SPLIT: readonly { readonly name: string; readonly lifts: readonly Lift[] }[] = [
  {
    name: 'Upper',
    lifts: [
      ['bench-press', 4],
      ['weighted-pull-up', 4],
      ['seated-cable-row', 3],
      ['lateral-raise', 3, 'a'],
      ['tricep-pushdown', 3, 'a'],
    ],
  },
  {
    name: 'Lower',
    lifts: [
      ['squat', 4],
      ['romanian-deadlift', 3],
      ['leg-press', 3],
      ['leg-curl', 3],
      ['standing-calf-raise', 3],
    ],
  },
  {
    name: 'Push',
    lifts: [
      ['seated-barbell-overhead-press', 4],
      ['incline-db-press', 3],
      ['cable-fly', 3],
      ['lateral-raise', 3],
      ['tricep-pushdown', 2],
      ['dips', 2],
    ],
  },
  {
    name: 'Pull',
    lifts: [
      ['barbell-row', 4],
      ['lat-pulldown', 3],
      ['seated-cable-row', 3],
      ['face-pull', 3],
      ['hammer-curl', 2],
      ['preacher-curl', 2],
    ],
  },
  {
    name: 'Legs',
    lifts: [
      ['deadlift', 3],
      ['hip-thrust', 3],
      ['bulgarian-split-squat', 3],
      ['leg-extension', 3],
      ['leg-curl', 3],
    ],
  },
];

export const STARTER_IDS: readonly string[] = [...new Set(SPLIT.flatMap((d) => d.lifts.map((l) => l[0])))];

/** The starter routines and a weekly rotation: Upper, Lower, rest, Push, Pull, Legs, rest. */
export function starterProgram(
  library: (id: string) => Exercise | null,
  newId: () => string,
): { routines: Routine[]; program: Program } {
  const routines: Routine[] = SPLIT.map((d, order) => ({
    id: newId(),
    name: d.name,
    order,
    exercises: d.lifts.flatMap(([exerciseId, sets, superset]) => {
      const e = library(exerciseId);
      return e ? [{ ...planFor(e, exerciseId, sets), superset: superset ?? null }] : [];
    }),
  }));
  const [upper, lower, push, pull, legs] = routines.map((r) => r.id);
  return {
    routines,
    program: {
      id: newId(),
      name: 'My split',
      kind: 'rotation',
      days: [upper!, lower!, null, push!, pull!, legs!, null],
      position: 0,
      lastDay: null,
      block: null,
    },
  };
}

/** A plan of the routines somebody has already: in their order, with a rest day after every two. */
export function programOf(routines: readonly Routine[], id: string): Program {
  const days = routines.flatMap((r, i) => (i % 2 === 1 || i === routines.length - 1 ? [r.id, null] : [r.id]));
  return { id, name: 'My plan', kind: 'rotation', days, position: 0, lastDay: null, block: null };
}
