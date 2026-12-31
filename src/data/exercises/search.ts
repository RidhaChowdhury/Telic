import { workSets, setStats, type Exercise, type LiftType } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';

/** The chips on the picker. */
export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'legs' | 'arms' | 'core';

export const MUSCLE_GROUPS: readonly { readonly id: MuscleGroup; readonly label: string }[] = [
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'legs', label: 'Legs' },
  { id: 'arms', label: 'Arms' },
  { id: 'core', label: 'Core' },
];

/** What a lift is done with, as the picker's chips and an own lift name it. An own lift stores the id itself. */
export const KITS = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'cable', label: 'Cable' },
  { id: 'machine', label: 'Machine' },
  { id: 'bodyweight', label: 'Bodyweight' },
  { id: 'kettlebell', label: 'Kettlebell' },
  { id: 'band', label: 'Band' },
  { id: 'other', label: 'Other' },
] as const;

export type Kit = (typeof KITS)[number]['id'];

/** RepDB's words for kit that say something else than their chip. Words with "machine" in them need no line. */
const KIT_OF: Readonly<Record<string, Kit>> = {
  ez_bar: 'barbell',
  trap_bar: 'barbell',
  leg_press: 'machine',
  hack_squat: 'machine',
  leg_extension: 'machine',
  leg_curl: 'machine',
  pec_deck: 'machine',
  glute_ham_developer: 'machine',
  pull_up_bar: 'bodyweight',
  dip_station: 'bodyweight',
  rings: 'bodyweight',
  suspension_trainer: 'bodyweight',
  climbing_rope: 'bodyweight',
  flat_bench: 'bodyweight',
  plyo_box: 'bodyweight',
  resistance_band: 'band',
  loop_band: 'band',
};

/** The chip a lift's equipment belongs to. What no chip names is Other, so every lift can be found. */
export function kitOf(equipment: string): Kit {
  const known = KIT_OF[equipment] ?? KITS.find((k) => k.id === equipment)?.id;
  return known ?? (equipment.includes('machine') ? 'machine' : 'other');
}

/** RepDB muscle id -> what a person calls it, and which chip it belongs to. */
const MUSCLES: Readonly<Record<string, { label: string; group: MuscleGroup }>> = {
  pectoralis_major: { label: 'Chest', group: 'chest' },
  latissimus_dorsi: { label: 'Lats', group: 'back' },
  rhomboids: { label: 'Upper back', group: 'back' },
  trapezius: { label: 'Traps', group: 'back' },
  erector_spinae: { label: 'Lower back', group: 'back' },
  quadratus_lumborum: { label: 'Lower back', group: 'back' },
  infraspinatus_teres_minor: { label: 'Rotator cuff', group: 'back' },
  anterior_deltoid: { label: 'Front delts', group: 'shoulders' },
  lateral_deltoid: { label: 'Side delts', group: 'shoulders' },
  posterior_deltoid: { label: 'Rear delts', group: 'shoulders' },
  supraspinatus: { label: 'Rotator cuff', group: 'shoulders' },
  quadriceps: { label: 'Quads', group: 'legs' },
  hamstrings: { label: 'Hamstrings', group: 'legs' },
  gluteus_maximus: { label: 'Glutes', group: 'legs' },
  gluteus_medius: { label: 'Glutes', group: 'legs' },
  gastrocnemius: { label: 'Calves', group: 'legs' },
  soleus: { label: 'Calves', group: 'legs' },
  adductors: { label: 'Adductors', group: 'legs' },
  abductors: { label: 'Abductors', group: 'legs' },
  hip_flexors: { label: 'Hip flexors', group: 'legs' },
  tibialis_anterior: { label: 'Shins', group: 'legs' },
  biceps_brachii: { label: 'Biceps', group: 'arms' },
  triceps_brachii: { label: 'Triceps', group: 'arms' },
  brachialis: { label: 'Biceps', group: 'arms' },
  brachioradialis: { label: 'Forearms', group: 'arms' },
  forearm_flexors: { label: 'Forearms', group: 'arms' },
  forearm_extensors: { label: 'Forearms', group: 'arms' },
  forearms: { label: 'Forearms', group: 'arms' },
  rectus_abdominis: { label: 'Abs', group: 'core' },
  transverse_abdominis: { label: 'Abs', group: 'core' },
  obliques: { label: 'Obliques', group: 'core' },
  serratus_anterior: { label: 'Serratus', group: 'core' },
};

const sentence = (id: string) => {
  const s = id.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** "pectoralis_major" -> "Chest". Never shows an underscore, even for a muscle we haven't named. */
export const muscleLabel = (id: string): string => MUSCLES[id]?.label ?? sentence(id);

export const muscleGroup = (id: string): MuscleGroup | null => MUSCLES[id]?.group ?? null;

/** "Chest · Triceps": the first main muscles, each name once. */
export function mainMuscles(e: Pick<Exercise, 'primaryMuscles'>, max = 2): string {
  return [...new Set(e.primaryMuscles.map(muscleLabel))].slice(0, max).join(' · ');
}

export interface SearchOptions {
  /** Only lifts whose main muscles are in one of these. None = every muscle. */
  readonly muscles?: readonly MuscleGroup[];
  /** Only lifts done with one of these. None = any. Together with muscles, both have to fit. */
  readonly kits?: readonly Kit[];
  /** Exercise ids, newest first. Ranks above the rest of an equal match. */
  readonly recentIds?: readonly string[];
}

interface Entry {
  readonly exercise: Exercise;
  /** Lower-case words of the name: "pull-up" is ["pull", "up"]. */
  readonly words: readonly string[];
  readonly key: string;
  /** Words of muscles (both our names and RepDB's) and equipment. */
  readonly extra: readonly string[];
  readonly groups: readonly MuscleGroup[];
  readonly kit: Kit;
}

const split = (s: string) =>
  s
    .toLowerCase()
    .replace(/'/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// One entry per exercise object, built the first time it is searched.
const entries = new WeakMap<Exercise, Entry>();

function entryFor(e: Exercise): Entry {
  let entry = entries.get(e);
  if (!entry) {
    const words = split(e.name);
    const muscles = [...e.primaryMuscles, ...e.secondaryMuscles];
    entry = {
      exercise: e,
      words,
      key: words.join(' '),
      extra: [...muscles.flatMap((m) => [...split(m), ...split(muscleLabel(m))]), ...split(e.equipment)],
      groups: e.primaryMuscles.flatMap((m) => muscleGroup(m) ?? []),
      kit: kitOf(e.equipment),
    };
    entries.set(e, entry);
  }
  return entry;
}

/** Gym shorthand, expanded before matching. Plurals of tricep/bicep work because matching is by word start. */
const SHORTHAND: Readonly<Record<string, readonly string[]>> = {
  db: ['dumbbell'],
  dbs: ['dumbbell'],
  bb: ['barbell'],
  kb: ['kettlebell'],
  ohp: ['overhead', 'press'],
  rdl: ['romanian', 'deadlift'],
  bw: ['bodyweight'],
  pullup: ['pull', 'up'],
  pullups: ['pull', 'up'],
  chinup: ['chin', 'up'],
  chinups: ['chin', 'up'],
  pushup: ['push', 'up'],
  pushups: ['push', 'up'],
  situp: ['sit', 'up'],
  situps: ['sit', 'up'],
  triceps: ['tricep'],
  biceps: ['bicep'],
};

export function queryWords(query: string): string[] {
  return split(query).flatMap((w) => SHORTHAND[w] ?? [w]);
}

const TYPE_ORDER: Readonly<Record<LiftType, number>> = { compound: 0, 'two-muscle': 1, isolation: 2 };

/** 0 = word starts a name word, 1 = inside the name, 2 = only in muscles or equipment. Null = no match. */
function wordTier(entry: Entry, w: string): 0 | 1 | 2 | null {
  if (entry.words.some((n) => n.startsWith(w))) return 0;
  if (entry.key.includes(w)) return 1;
  if (entry.extra.some((x) => x.startsWith(w))) return 2;
  return null;
}

/**
 * Matches every word of the query, in any order. Best first: exact name,
 * name starts with the query, recent lifts, compounds, then the rest.
 * Results with a word found only in muscles or equipment come after those
 * found in the name.
 */
export function searchExercises(query: string, all: readonly Exercise[], opts: SearchOptions = {}): Exercise[] {
  const words = queryWords(query);
  const joined = words.join(' ');
  const { muscles = [], kits = [] } = opts;
  const recent = new Map((opts.recentIds ?? []).map((id, i) => [id, i]));
  const hits: { e: Exercise; tier: number; cls: number; recent: number }[] = [];
  for (const exercise of all) {
    const entry = entryFor(exercise);
    if (muscles.length && !entry.groups.some((g) => muscles.includes(g))) continue;
    if (kits.length && !kits.includes(entry.kit)) continue;
    let tier = 0;
    for (const w of words) {
      const t = wordTier(entry, w);
      if (t === null) {
        tier = -1;
        break;
      }
      tier = Math.max(tier, t);
    }
    if (tier < 0) continue;
    const r = recent.get(exercise.id);
    const cls =
      words.length && entry.key === joined
        ? 0
        : words.length && entry.key.startsWith(joined)
          ? 1
          : r !== undefined
            ? 2
            : exercise.liftType === 'compound'
              ? 3
              : 4;
    hits.push({ e: exercise, tier, cls, recent: r ?? Infinity });
  }
  hits.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.cls - b.cls ||
      a.recent - b.recent ||
      TYPE_ORDER[a.e.liftType] - TYPE_ORDER[b.e.liftType] ||
      a.e.name.localeCompare(b.e.name),
  );
  return hits.map((h) => h.e);
}

/** Equipment that cannot stand in for a loaded lift. */
const LIGHT = /band|ball|dome|bodyweight|suspension|trx|assisted|towel|none/;

/**
 * Lifts to do instead while a machine is taken: the same main muscles, best
 * first. One you have done before beats one you have not, then one with real
 * weight, then other equipment (the same machine is taken too), then the most
 * alike by name and muscles.
 */
export function similarLifts(
  lift: Pick<Exercise, 'id' | 'name' | 'primaryMuscles' | 'secondaryMuscles' | 'equipment'>,
  all: readonly Exercise[],
  opts: { readonly recentIds?: readonly string[]; readonly not?: readonly string[]; readonly max?: number } = {},
): Exercise[] {
  if (lift.primaryMuscles.length === 0) return [];
  const skip = new Set([lift.id, ...(opts.not ?? [])]);
  const recent = new Map((opts.recentIds ?? []).map((id, i) => [id, i]));
  const loaded = !LIGHT.test(lift.equipment);
  const words = new Set(split(lift.name));
  const alike = (e: Exercise) => {
    const own = split(e.name).filter((w) => !e.equipment.includes(w));
    const same = own.filter((w) => words.has(w)).length;
    return same * 2 - (own.length - same);
  };
  const shared = (e: Exercise) =>
    e.primaryMuscles.filter((m) => lift.primaryMuscles.includes(m)).length * 2 +
    e.secondaryMuscles.filter((m) => lift.secondaryMuscles.includes(m)).length;
  const rank = (e: Exercise) => [
    recent.has(e.id) ? 0 : 1,
    loaded && LIGHT.test(e.equipment) ? 1 : 0,
    e.equipment === lift.equipment ? 1 : 0,
    -alike(e),
    -shared(e),
    recent.get(e.id) ?? 0,
  ];
  const others = all.filter((e) => !skip.has(e.id));
  const every = others.filter((e) => lift.primaryMuscles.every((m) => e.primaryMuscles.includes(m)));
  return (every.length ? every : others.filter((e) => e.primaryMuscles.some((m) => lift.primaryMuscles.includes(m))))
    .map((e) => ({ e, r: rank(e) }))
    .sort((a, b) => {
      const i = a.r.findIndex((x, k) => x !== b.r[k]);
      return i < 0 ? a.e.name.localeCompare(b.e.name) : a.r[i]! - b.r[i]!;
    })
    .slice(0, opts.max ?? 2)
    .map((x) => x.e);
}

export interface RecentLift {
  readonly exerciseId: string;
  /** The best set of the last time it was done. */
  readonly best: { readonly weightKg: number | null; readonly reps: number } | null;
}

/** Lifts from finished sessions, newest first, one row each. */
export function recentLifts(sessions: readonly WorkoutSession[]): RecentLift[] {
  const seen = new Set<string>();
  const out: RecentLift[] = [];
  const finished = sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const s of finished) {
    for (const e of s.exercises) {
      if (!e.exerciseId || seen.has(e.exerciseId) || !workSets(e.sets).some((x) => x.done)) continue;
      seen.add(e.exerciseId);
      const best = setStats(e.sets).best;
      out.push({ exerciseId: e.exerciseId, best });
    }
  }
  return out;
}
