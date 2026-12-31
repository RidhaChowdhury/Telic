import type { z } from 'zod';

import type { SessionRecord, SetRecord, WorkoutSession } from './entities/training';

type Whole = z.infer<typeof WorkoutSession>;
type Head = z.infer<typeof SessionRecord>;
type OneSet = z.infer<typeof SetRecord>;

/** Lifts typed in before the exercise library have no plan, so their place in the list is their key. */
export const exerciseKey = (e: Whole['exercises'][number], i: number) => e.plan?.key ?? `x${i}`;
export const setId = (sessionId: string, key: string, order: number) => `${sessionId}.${key}.${order}`.replace(/\s/g, '_');

/** A set and a lift as they are named here: `exerciseKey` and `order` say where a set stands, `id` which one it is. */
type Placed = Omit<Whole, 'exercises'> & {
  readonly exercises: readonly (Whole['exercises'][number] & {
    readonly key: string;
    readonly sets: readonly (Whole['exercises'][number]['sets'][number] & { readonly id: string; readonly order: number })[];
  })[];
};
type Named = Whole['exercises'][number] & { readonly key?: string };
type NamedSet = Named['sets'][number] & { readonly order?: number };

const free = (used: ReadonlySet<string>, name: string) => {
  let out = name;
  for (let n = 2; used.has(out); n++) out = `${name}~${n}`;
  return out;
};

/**
 * Gives every lift a key and every set an id and a place number, and leaves those that are there. Screens make a set
 * without an id and take one out by leaving it out, so what a set was called before is looked up in `before`.
 *
 * A set keeps its id and its place for good: numbered anew after one was taken out, the others would count as edited
 * and undo what another phone did to them. So places can have gaps, and a new set comes after the last one.
 *
 * In a workout seen for the first time the place names the set. Two phones that import the same file, or get this build
 * with the same workouts, then call the same set the same. After that `newId` does, so two phones can each add one.
 */
export function placeSets(s: Whole, before: Whole | null = null, newId: () => string = () => ''): Placed {
  const old = (before?.exercises ?? []) as readonly Named[];
  const keys = new Map<number, string>();
  const used = new Set<string>();
  const take = (i: number, key: string) => (keys.set(i, key), used.add(key));
  s.exercises.forEach(({ key }: Named, i) => key !== undefined && !used.has(key) && take(i, key));
  s.exercises.forEach((e, i) => {
    if (keys.has(i)) return;
    const was = old[i];
    const same = was?.key !== undefined && was.name === e.name && was.plan?.key === e.plan?.key && !used.has(was.key);
    // A lift typed in by name is called by its place only the first time: later that place may have been another's.
    take(i, same ? was.key! : free(used, before && !e.plan ? `x${newId()}` : exerciseKey(e, i)));
  });

  const known = new Set(old.flatMap((e) => e.sets.flatMap((x) => x.id ?? [])));
  // A set copied from another workout brings an id that is not its own.
  const isOurs = (id: string | undefined): id is string => id !== undefined && (known.has(id) || id.startsWith(`${s.id}.`));
  const given = new Set(s.exercises.flatMap((e) => e.sets.flatMap((x) => (isOurs(x.id) ? x.id : []))));
  const named = new Set<string>();
  const exercises = s.exercises.map((e, i) => {
    const key = keys.get(i)!;
    const places = (old.find((o) => o.key === key)?.sets ?? []) as readonly NamedSet[];
    let last: { id: string; order: number } | null = null;
    const sets = e.sets.map((set: NamedSet, n) => {
      const own = isOurs(set.id) && !named.has(set.id);
      // Without an id but in the place of one that is gone: it is that set, as a screen that was a moment behind has it.
      const there = places[n];
      const was = !own && there?.id !== undefined && !given.has(there.id) && !named.has(there.id) ? there : null;
      const fresh = () => free(new Set([...given, ...named]), before ? `${s.id}.${newId()}` : setId(s.id, key, n));
      const id = own ? set.id! : (was?.id ?? fresh());
      let order = (own ? set.order : was?.order) ?? (before && last ? last.order + 1 : n);
      if (last && (order < last.order || (order === last.order && id < last.id))) order = last.order + 1;
      named.add(id);
      last = { id, order };
      return set.id === id && set.order === order ? (set as typeof set & { id: string; order: number }) : { ...set, id, order };
    });
    return { ...e, key, sets };
  });
  return { ...s, exercises };
}

/** Screens and rules use a session with its sets inside. Storage and sync use this split. */
export function splitSession(s: Whole): { session: Head; sets: OneSet[] } {
  const sets: OneSet[] = [];
  const exercises = placeSets(s).exercises.map(({ sets: own, ...head }) => {
    for (const set of own) sets.push({ ...set, sessionId: s.id, exerciseKey: head.key });
    return head;
  });
  return { session: { ...s, exercises }, sets };
}

/** The same workout again, with the names this phone keeps on its lifts and sets. Two sets in one place go by id. */
export function rejoinSession(session: Head, sets: readonly OneSet[]): Placed {
  const by = new Map<string, OneSet[]>();
  for (const s of sets) by.set(s.exerciseKey, [...(by.get(s.exerciseKey) ?? []), s]);
  return {
    ...session,
    exercises: session.exercises.map((head) => ({
      ...head,
      sets: (by.get(head.key) ?? [])
        .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
        .map(({ sessionId: _s, exerciseKey: _e, ...set }) => set),
    })),
  };
}

/** Without those names: the shape the build before release 1 reads. */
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
