import type { ProgramKind } from '@/domain/lifting';

/** After a name: "My split · rotation". */
export const KIND_NAME: Record<ProgramKind, string> = { list: 'routine list', rotation: 'rotation', block: 'block' };

/** The card title and the one line under it, from the spec. */
export const KIND_CARD: Record<ProgramKind, { title: string; line: (weeks: number) => string }> = {
  list: { title: 'Routine list', line: () => 'Pick any day. Nothing is scheduled.' },
  rotation: { title: 'Weekly rotation', line: () => 'Your days in order. Miss one and it slides.' },
  block: { title: 'Block of weeks', line: (weeks) => `Sets build for ${weeks - 1} weeks, then a deload.` },
};
