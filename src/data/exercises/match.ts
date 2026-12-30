import type { WorkoutSession } from '@/domain/log';

import { LIBRARY, libraryExercise, type LibraryExercise } from './library';

/** "Pull-Ups" and "pull up" are the same key. Only the last word loses its plural s. */
function key(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const last = words.length - 1;
  if (last >= 0 && words[last]!.length > 2 && words[last]!.endsWith('s') && !words[last]!.endsWith('ss'))
    words[last] = words[last]!.slice(0, -1);
  return words.join(' ');
}

/**
 * Other names for library lifts, as MacroFactor, Hevy, Strong and people write
 * them. A bare name means the usual version (barbell squat, cable pushdown).
 * "(Dumbbell)" and other equipment in brackets are written after the name.
 */
const ALIASES: readonly (readonly [id: string, ...names: string[]])[] = [
  ['squat', 'back squat', 'squat', 'barbell squat', 'squat barbell', 'back squat barbell'],
  ['bench-press', 'bench press', 'flat bench press', 'bench press barbell'],
  ['deadlift', 'deadlift', 'conventional deadlift', 'deadlift barbell'],
  [
    'ohp',
    'overhead press',
    'ohp',
    'military press',
    'standing overhead press',
    'overhead press barbell',
    'shoulder press barbell',
  ],
  ['seated-barbell-overhead-press', 'seated overhead press', 'seated overhead press barbell'],
  ['barbell-row', 'barbell row', 'bent over row', 'bent over row barbell', 'bent over barbell row'],
  ['pull-up', 'pull up', 'pullup', 'pull up bodyweight', 'pull up strict'],
  ['weighted-pull-up', 'weighted pull up', 'pull up weighted'],
  ['chin-ups', 'chin up', 'chinup', 'chin up bodyweight'],
  ['romanian-deadlift', 'romanian deadlift', 'rdl', 'romanian deadlift barbell'],
  ['incline-bench-press', 'incline bench press', 'incline bench press barbell'],
  [
    'incline-db-press',
    'incline dumbbell press',
    'incline bench press dumbbell',
    'incline press dumbbell',
    'incline dumbbell bench press',
    'incline db press',
  ],
  ['db-bench-press', 'dumbbell bench press', 'bench press dumbbell', 'db bench press'],
  ['dumbbell-shoulder-press', 'dumbbell shoulder press', 'shoulder press dumbbell', 'overhead press dumbbell'],
  ['seated-db-press', 'seated dumbbell shoulder press', 'seated shoulder press dumbbell'],
  ['lat-pulldown', 'lat pulldown', 'lat pull down', 'lat pulldown cable', 'lat pulldown machine'],
  ['leg-press', 'leg press', 'leg press machine'],
  ['lateral-raise', 'lateral raise', 'lateral raise dumbbell', 'side lateral raise'],
  ['cable-lateral-raise', 'lateral raise cable'],
  [
    'tricep-pushdown',
    'tricep pushdown',
    'triceps pushdown',
    'triceps pushdown cable',
    'tricep pushdown cable',
    'triceps pressdown',
  ],
  ['seated-cable-row', 'seated cable row', 'seated row', 'seated row cable', 'cable row'],
  ['hammer-curl', 'hammer curl', 'hammer curl dumbbell'],
  ['bicep-curl', 'bicep curl', 'biceps curl', 'bicep curl dumbbell', 'biceps curl dumbbell', 'dumbbell curl', 'curl dumbbell'],
  ['barbell-curl', 'barbell curl', 'bicep curl barbell', 'biceps curl barbell', 'curl barbell'],
  ['preacher-curl', 'preacher curl', 'preacher curl barbell'],
  ['dips', 'dip', 'dips', 'chest dip', 'dip bodyweight'],
  ['weighted-dips', 'weighted dip', 'dip weighted'],
  ['face-pull', 'face pull', 'face pull cable'],
  ['hip-thrust', 'hip thrust', 'hip thrust barbell'],
  ['leg-curl', 'leg curl', 'lying leg curl', 'leg curl machine', 'lying leg curl machine'],
  ['seated-leg-curl', 'seated leg curl', 'seated leg curl machine'],
  ['leg-extension', 'leg extension', 'leg extension machine'],
  ['standing-calf-raise', 'standing calf raise', 'standing calf raise machine'],
  ['cable-fly', 'cable fly', 'cable crossover', 'chest fly cable'],
  ['db-fly', 'dumbbell fly', 'chest fly dumbbell'],
  ['pec-deck', 'pec deck', 'pec deck fly', 'butterfly'],
  ['shrug', 'shrug', 'barbell shrug', 'shrug barbell'],
  ['t-bar-row', 't bar row', 't bar row machine'],
  ['push-up', 'push up', 'pushup', 'push up bodyweight'],
  ['close-grip-bench-press', 'close grip bench press', 'close grip bench press barbell'],
  ['front-squat', 'front squat', 'front squat barbell'],
  ['goblet-squat', 'goblet squat', 'goblet squat dumbbell'],
  ['skull-crusher', 'skull crusher', 'skullcrusher', 'skull crusher barbell'],
  ['good-morning', 'good morning', 'good morning barbell'],
];

const byKey = new Map<string, string>();
for (const e of LIBRARY) if (!byKey.has(key(e.name))) byKey.set(key(e.name), e.id);
for (const [id, ...names] of ALIASES) for (const n of names) if (!byKey.has(key(n))) byKey.set(key(n), id);

/** Exposed so a test can check every alias points at a real lift. */
export const ALIAS_IDS: readonly string[] = ALIASES.map(([id]) => id);

const NO_EQUIPMENT = new Set(['bodyweight', 'body weight', 'none']);

/**
 * The library lift an old name means, or null. Reads "Bench Press (Barbell)"
 * as "Barbell Bench Press". Never guesses: "Bench Press (Dumbbell)" is not the
 * barbell lift, and a name we don't know stays unmatched.
 */
export function matchLibrary(name: string): LibraryExercise | null {
  const paren = /^(.*?)\s*[(,]\s*([^)]*?)\s*\)?\s*$/.exec(name);
  const base = paren?.[1] ?? name;
  const equipment = paren?.[2]?.trim().toLowerCase() ?? '';
  const tries = [name];
  if (equipment) {
    tries.push(`${equipment} ${base}`, `${base} ${equipment}`);
    if (equipment === 'barbell' || NO_EQUIPMENT.has(equipment)) tries.push(base);
  }
  for (const t of tries) {
    const id = byKey.get(key(t));
    const found = id ? libraryExercise(id) : null;
    if (found) return found;
  }
  return null;
}

/** Sessions that gained an exerciseId, with only those lifts changed. Names stay as they were logged. */
export function linkOldLifts(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  const out: WorkoutSession[] = [];
  for (const s of sessions) {
    if (s.kind !== 'lift') continue;
    let changed = false;
    const exercises = s.exercises.map((e) => {
      if (e.exerciseId) return e;
      const match = matchLibrary(e.name);
      if (!match) return e;
      changed = true;
      return { ...e, exerciseId: match.id };
    });
    if (changed) out.push({ ...s, exercises });
  }
  return out;
}
