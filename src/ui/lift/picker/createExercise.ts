import { normalName, type Exercise, type LiftType } from '@/domain/lifting';
import { LIBRARY, muscleGroup, type Kit } from '@/state/exercises';

/** The muscles to choose from, as people name them, with RepDB's word for each. */
export const CREATE_MUSCLES = [
  { id: 'chest', muscle: 'pectoralis_major', label: 'Chest' },
  { id: 'back', muscle: 'latissimus_dorsi', label: 'Back' },
  { id: 'shoulders', muscle: 'lateral_deltoid', label: 'Shoulders' },
  { id: 'biceps', muscle: 'biceps_brachii', label: 'Biceps' },
  { id: 'triceps', muscle: 'triceps_brachii', label: 'Triceps' },
  { id: 'forearms', muscle: 'forearm_flexors', label: 'Forearms' },
  { id: 'abs', muscle: 'rectus_abdominis', label: 'Abs' },
  { id: 'quads', muscle: 'quadriceps', label: 'Quads' },
  { id: 'hamstrings', muscle: 'hamstrings', label: 'Hamstrings' },
  { id: 'glutes', muscle: 'gluteus_maximus', label: 'Glutes' },
  { id: 'calves', muscle: 'gastrocnemius', label: 'Calves' },
] as const;

export type OwnMuscle = (typeof CREATE_MUSCLES)[number]['id'];

const muscleOf = (id: OwnMuscle) => CREATE_MUSCLES.find((m) => m.id === id)!.muscle;

export interface CreateInput {
  readonly name: string;
  readonly liftType: LiftType;
  readonly repMin: number;
  readonly repMax: number;
  /** Null until it is picked. Both decide what a lift weighs next time and what is left out when something hurts, so neither is guessed. */
  readonly equipment: Kit | null;
  readonly muscle: OwnMuscle | null;
}

/** What is wrong with the name, or null. Compares the library and the user's own lifts, ignoring case and spacing. */
export function nameError(name: string, custom: readonly Exercise[]): string | null {
  const n = normalName(name);
  if (!n) return 'Give it a name.';
  if ([...LIBRARY, ...custom].some((e) => normalName(e.name) === n)) return 'A lift with that name already exists.';
  return null;
}

/** What is still in the way of saving, in the order of the page. Empty = it can be saved. */
export function missing(input: CreateInput, custom: readonly Exercise[]): string[] {
  return [
    nameError(input.name, custom),
    input.equipment ? null : 'Pick the equipment.',
    input.muscle ? null : 'Pick the main muscle.',
  ].filter((x) => x !== null);
}

/** The lift, or null while something is missing. */
export function buildExercise(input: CreateInput, id: string): Exercise | null {
  if (!input.equipment || !input.muscle) return null;
  const muscle = muscleOf(input.muscle);
  return {
    id,
    name: input.name.trim().replace(/\s+/g, ' '),
    liftType: input.liftType,
    equipment: input.equipment,
    lowerBody: muscleGroup(muscle) === 'legs',
    primaryMuscles: [muscle],
    secondaryMuscles: [],
    custom: true,
    repRange: [input.repMin, input.repMax],
  };
}
