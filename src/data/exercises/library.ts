import type { Exercise } from '@/domain/lifting/types';
import data from '@/generated/exercises.json';

/** An exercise from the bundled RepDB set (scripts/fetch-exercises.mjs). Works offline. */
export interface LibraryExercise extends Exercise {
  readonly instructions: readonly string[];
}

export const LIBRARY = data as unknown as readonly LibraryExercise[];

const byId = new Map(LIBRARY.map((e) => [e.id, e]));

export const libraryExercise = (id: string): LibraryExercise | null => byId.get(id) ?? null;

/** Library first, then the user's own exercises. */
export function findExercise(id: string, custom: readonly Exercise[]): Exercise | null {
  return byId.get(id) ?? custom.find((e) => e.id === id) ?? null;
}

/** Shown wherever pictures appear in full and on the About screen. The licence asks for it. */
export const PICTURE_CREDIT = { text: 'Exercise data by RepDB (repdb.co)', url: 'https://repdb.co' } as const;
