import type { z } from 'zod';

import type { SessionRecord, SetRecord, WorkoutSession } from './entities/training';

type Whole = z.infer<typeof WorkoutSession>;
type Head = z.infer<typeof SessionRecord>;
type OneSet = z.infer<typeof SetRecord>;

/** Lifts typed in before the exercise library have no plan, so their place in the list is their key. */
export const exerciseKey = (e: Whole['exercises'][number], i: number) => e.plan?.key ?? `x${i}`;
export const setId = (sessionId: string, key: string, order: number) => `${sessionId}.${key}.${order}`.replace(/\s/g, '_');

/** Screens and rules use a session with its sets inside. Storage and sync use this split. */
export function splitSession(s: Whole): { session: Head; sets: OneSet[] } {
  const sets: OneSet[] = [];
  const exercises = s.exercises.map(({ sets: own, ...head }, i) => {
    const key = exerciseKey({ ...head, sets: own }, i);
    own.forEach((set, order) =>
      sets.push({ ...set, id: set.id ?? setId(s.id, key, order), sessionId: s.id, exerciseKey: key, order }),
    );
    return { key, ...head };
  });
  return { session: { ...s, exercises }, sets };
}

export function joinSession(session: Head, sets: readonly OneSet[]): Whole {
  const by = new Map<string, OneSet[]>();
  for (const s of sets) by.set(s.exerciseKey, [...(by.get(s.exerciseKey) ?? []), s]);
  return {
    ...session,
    exercises: session.exercises.map(({ key, ...head }) => ({
      ...head,
      sets: (by.get(key) ?? [])
        .sort((a, b) => a.order - b.order)
        .map(({ sessionId: _s, exerciseKey: _e, order: _o, ...set }) => set),
    })),
  };
}

/** A session from an old backup still has its sets inside. */
export const isWhole = (body: unknown): body is Whole =>
  !!body &&
  typeof body === 'object' &&
  Array.isArray((body as Whole).exercises) &&
  (body as Whole).exercises.every((e) => Array.isArray(e.sets));
