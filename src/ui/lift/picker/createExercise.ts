import { LIBRARY } from '@/data/exercises/library';
import { muscleGroup } from '@/data/exercises/search';
import { normalName, type Exercise, type LiftType } from '@/domain/lifting';

export const EQUIPMENT = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'cable', label: 'Cable' },
  { id: 'machine', label: 'Machine' },
  { id: 'bodyweight', label: 'Bodyweight' },
] as const;

/** The muscles to choose from, as people name them, with RepDB's id for each. */
export const CREATE_MUSCLES = [
  { id: 'pectoralis_major', label: 'Chest' },
  { id: 'latissimus_dorsi', label: 'Back' },
  { id: 'lateral_deltoid', label: 'Shoulders' },
  { id: 'biceps_brachii', label: 'Biceps' },
  { id: 'triceps_brachii', label: 'Triceps' },
  { id: 'forearm_flexors', label: 'Forearms' },
  { id: 'rectus_abdominis', label: 'Abs' },
  { id: 'quadriceps', label: 'Quads' },
  { id: 'hamstrings', label: 'Hamstrings' },
  { id: 'gluteus_maximus', label: 'Glutes' },
  { id: 'gastrocnemius', label: 'Calves' },
] as const;

export const isLowerBody = (muscleId: string) => muscleGroup(muscleId) === 'legs';

export interface CreateInput {
  readonly name: string;
  readonly liftType: LiftType;
  readonly repMin: number;
  readonly repMax: number;
  readonly equipment: string;
  readonly muscleId: string;
}

/** What is wrong with the name, or null. Compares the library and the user's own lifts, ignoring case and spacing. */
export function nameError(name: string, custom: readonly Exercise[]): string | null {
  const n = normalName(name);
  if (!n) return 'Give it a name.';
  if ([...LIBRARY, ...custom].some((e) => normalName(e.name) === n)) return 'A lift with that name already exists.';
  return null;
}

export function buildExercise(input: CreateInput, id: string): Exercise {
  return {
    id,
    name: input.name.trim().replace(/\s+/g, ' '),
    liftType: input.liftType,
    equipment: input.equipment,
    lowerBody: isLowerBody(input.muscleId),
    primaryMuscles: [input.muscleId],
    secondaryMuscles: [],
    custom: true,
    repRange: [input.repMin, input.repMax],
  };
}
