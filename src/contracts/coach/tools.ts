import { z } from 'zod';

import { ClockTime, DayKey, RecordId, ShortText, type Release } from '../common';
import { MemoryKind } from '../entities/coach';
import { Meal } from '../entities/food';
import type { Kind } from '../records';

/**
 * What the coach may do. The list, limits and wording are the coach lane's (coach/SPEC.md, 8.7).
 * - `read`: looked up with the same functions the screens use. On the phone, except the food index.
 * - `propose`: a form. It becomes a PlanChange card and does nothing until the person agrees,
 *   unless they chose "do and tell" for that area.
 * - `show`: draws something. Changes nothing.
 * No tool sends or deletes anything, and none can set a weight on the bar.
 *
 * The model's JSON schemas come from `modelTools()`. The API enforces types, required keys and
 * enums, but not lengths, ranges or refinements, so every input is parsed again with these schemas.
 */
export interface CoachTool {
  readonly description: string;
  readonly effect: 'read' | 'propose' | 'show';
  readonly runs: 'phone' | 'server';
  readonly input: z.ZodObject;
  /** Kinds of record it may return or touch. Each must have `coach: true` in RECORDS. */
  readonly kinds: readonly Kind[];
  /** Switches in Settings > Coach > What it can see. Any one off leaves out that part. */
  readonly needs: readonly ('recovery' | 'training' | 'food' | 'body' | 'places')[];
  /** Permission a proposal falls under. */
  readonly area?: 'foodLog' | 'session' | 'week' | 'foodTarget' | 'reminders' | 'goal' | 'memory';
  /** Works even when its area is "never", because it only makes training safer. */
  readonly always?: true;
  /** Offered on the light route too: the coach lane's six, and escalate, so no route is without it. */
  readonly light?: true;
  readonly release: Release;
}

const tools = <T extends Record<string, CoachTool>>(t: T) => t;
const { strictObject: form } = z;
const words = (max: number) => z.string().min(1).max(max);

export const COACH_TOOLS = tools({
  // ---------- read ----------
  get_today: {
    effect: 'read',
    runs: 'phone',
    needs: ['recovery', 'training', 'food'],
    kinds: ['day', 'planned', 'day_choice', 'food', 'target', 'situation'],
    release: 'R1',
    input: form({}),
    description:
      "Today: recovery score with its inputs and their usual values, today's session, food and water against target, and anything that hurts or is paused.",
  },
  get_week_plan: {
    effect: 'read',
    runs: 'phone',
    needs: ['training'],
    kinds: ['planned', 'week', 'session'],
    release: 'R1',
    input: form({ weekStart: DayKey }),
    description: 'One week, day by day: each session, its sets or minutes, and whether it is done.',
  },
  get_session: {
    effect: 'read',
    runs: 'phone',
    needs: ['training'],
    kinds: ['planned', 'session', 'set', 'routine'],
    release: 'R1',
    input: form({ sessionId: RecordId }),
    description: 'One session, planned or done: exercises, sets, rep ranges, reps in reserve, and the last time each was done.',
  },
  get_food_log: {
    effect: 'read',
    runs: 'phone',
    needs: ['food'],
    kinds: ['food', 'water', 'target'],
    light: true,
    release: 'R1',
    input: form({ day: DayKey }),
    description: 'Everything logged on one day, with totals.',
  },
  get_trend: {
    effect: 'read',
    runs: 'phone',
    needs: ['recovery', 'training', 'food', 'body'],
    kinds: ['day', 'night', 'measure', 'session', 'set', 'food', 'health_workout'],
    release: 'R1',
    input: form({
      metric: z.enum(['weight', 'hrv', 'rhr', 'sleep', 'kcal', 'protein', 'load', 'sets_by_muscle', 'pace']),
      days: z.number().int().min(7).max(180),
    }),
    description: 'How one number moved: first, last, average, change a week, and how many days are missing.',
  },
  find_exercises: {
    effect: 'read',
    runs: 'phone',
    needs: ['training'],
    kinds: ['exercise', 'gym'],
    release: 'R1',
    input: form({ like: RecordId.nullable(), muscles: z.array(ShortText).max(6), avoidArea: ShortText.nullable() }),
    description:
      'Up to 8 exercises that could replace one, or that train given muscles, and whether the current place has the equipment.',
  },
  search_food: {
    effect: 'read',
    runs: 'server',
    needs: ['food'],
    kinds: ['own_food', 'food'],
    light: true,
    release: 'R1',
    input: form({ query: words(80), limit: z.number().int().min(1).max(8) }),
    description: "Search the person's own foods and the food index. Use it before proposing a food log.",
  },

  // ---------- propose ----------
  propose_move_session: {
    effect: 'propose',
    runs: 'server',
    area: 'session',
    needs: ['training'],
    kinds: ['planned'],
    release: 'R1',
    input: form({ sessionId: RecordId, toDay: DayKey }),
    description: 'Move one planned session to another day of this week or the next.',
  },
  propose_swap_exercise: {
    effect: 'propose',
    runs: 'server',
    area: 'session',
    needs: ['training'],
    kinds: ['planned', 'routine'],
    release: 'R1',
    input: form({ sessionId: RecordId, exerciseId: RecordId, toExerciseId: RecordId, scope: z.enum(['today', 'always']) }),
    description: 'Replace one exercise with another from find_exercises, today or from now on.',
  },
  propose_shorten_session: {
    effect: 'propose',
    runs: 'server',
    area: 'session',
    needs: ['training'],
    kinds: ['planned'],
    release: 'R1',
    input: form({ sessionId: RecordId, minutes: z.number().int().min(15).max(240) }),
    description: 'Fit a session into fewer minutes. Big lifts or the main part stay, the rest is cut.',
  },
  propose_lighter_session: {
    effect: 'propose',
    runs: 'server',
    area: 'session',
    needs: ['training'],
    kinds: ['planned', 'day_choice'],
    release: 'R1',
    input: form({ sessionId: RecordId }),
    description: "Pick the session's own lighter version for its day.",
  },
  propose_week_change: {
    effect: 'propose',
    runs: 'server',
    area: 'week',
    needs: ['training'],
    kinds: ['planned', 'week', 'routine', 'setting'],
    release: 'R1',
    description: 'Up to 3 changes to the week: sets for one muscle, bedtime, or an easier week.',
    input: form({
      changes: z
        .array(
          form({
            kind: z.enum(['sets', 'bedtime', 'easier_week']),
            muscle: ShortText.nullable(),
            toSets: z.number().int().min(0).max(40).nullable(),
            toTime: ClockTime.nullable(),
          }),
        )
        .min(1)
        .max(3),
    }),
  },
  propose_travel: {
    effect: 'propose',
    runs: 'server',
    area: 'week',
    needs: ['training'],
    kinds: ['planned', 'situation'],
    release: 'R1',
    input: form({ days: z.array(DayKey).min(1).max(21), equipment: z.enum(['full', 'hotel', 'none']) }),
    description: 'Fit the sessions of these days to the equipment there. The normal plan returns after.',
  },
  propose_pain: {
    effect: 'propose',
    runs: 'server',
    area: 'week',
    needs: [],
    always: true,
    kinds: ['planned', 'situation'],
    release: 'R1',
    input: form({ area: z.enum(['shoulder', 'elbow', 'wrist', 'back', 'hip', 'knee', 'ankle', 'neck']) }),
    description:
      'Take out what loads a body area that hurts, for 7 days. Always shown with the line about seeing a doctor or physio.',
  },
  propose_pause: {
    effect: 'propose',
    runs: 'server',
    area: 'week',
    needs: [],
    always: true,
    kinds: ['planned', 'situation', 'target'],
    release: 'R1',
    input: form({ action: z.enum(['pause', 'resume']) }),
    description: 'Pause for illness: training off, food at maintenance, no reminders. Resume starts with one easier week.',
  },
  propose_food_target: {
    effect: 'propose',
    runs: 'server',
    area: 'foodTarget',
    needs: ['food', 'body'],
    kinds: ['target'],
    release: 'R1',
    input: form({ kcal: z.number().int().min(1200).max(6000), proteinG: z.number().int().min(40).max(400), why: words(200) }),
    description:
      'Change the daily calorie and protein target. Refused under the calorie floor or if weight would fall more than 1% a week.',
  },
  propose_food_log: {
    effect: 'propose',
    runs: 'server',
    area: 'foodLog',
    needs: ['food'],
    light: true,
    kinds: ['food'],
    release: 'R1',
    description: 'Log what the person said they ate, or what a photo shows. Use an id from search_food when there is one.',
    input: form({
      day: DayKey,
      meal: Meal,
      items: z
        .array(
          form({
            foodId: z.string().max(400).nullable(),
            name: words(120),
            amount: z.number().min(0.01).max(2000),
            unit: words(20),
            kcal: z.number().min(0).max(2500),
            proteinG: z.number().min(0).max(500),
            carbsG: z.number().min(0).max(500),
            fatG: z.number().min(0).max(500),
            sure: z.boolean(),
          }),
        )
        .min(1)
        .max(12),
    }),
  },
  propose_water: {
    effect: 'propose',
    runs: 'server',
    area: 'foodLog',
    needs: ['food'],
    light: true,
    kinds: ['water'],
    release: 'R1',
    input: form({ ml: z.number().int().min(50).max(2000) }),
    description: 'Log one drink of water.',
  },
  propose_reminder: {
    effect: 'propose',
    runs: 'server',
    area: 'reminders',
    needs: [],
    light: true,
    kinds: ['reminder'],
    release: 'R1',
    input: form({ text: words(60), day: DayKey, time: ClockTime }),
    description: 'Set one reminder, outside quiet hours. It counts toward the three notifications of that day.',
  },
  propose_goal: {
    effect: 'propose',
    runs: 'server',
    area: 'goal',
    needs: ['body'],
    kinds: ['goal'],
    release: 'R1',
    input: form({
      direction: z.enum(['lose', 'recomp', 'maintain', 'maingain', 'gain']),
      landKg: z.number().min(30).max(400).nullable(),
      pacePct: z.number().min(0).max(1).nullable(),
    }),
    description: 'Change the direction, end weight or pace of the goal. Always waits for a yes, whatever the settings say.',
  },
  memory: {
    effect: 'propose',
    runs: 'server',
    area: 'memory',
    needs: [],
    light: true,
    kinds: ['coach_memory'],
    release: 'R1',
    input: form({
      op: z.enum(['remember', 'forget']),
      kind: MemoryKind.nullable(),
      text: z.string().max(120).nullable(),
      expiresDays: z.number().int().min(1).max(365).nullable(),
      memoryId: RecordId.nullable(),
    }),
    description: 'Keep one lasting thing the person said about themselves, or forget one. Never a guess about health or mood.',
  },

  // ---------- show ----------
  start_activity: {
    effect: 'show',
    runs: 'phone',
    needs: [],
    kinds: ['planned'],
    release: 'R1',
    input: form({
      kind: z.enum(['run', 'session', 'mobility']),
      sessionId: RecordId.nullable(),
      minutes: z.number().int().min(5).max(480).nullable(),
    }),
    description: 'Show a card whose button opens that screen. The person starts it.',
  },
  show_card: {
    effect: 'show',
    runs: 'phone',
    needs: ['recovery', 'training', 'food'],
    kinds: ['day', 'food', 'session'],
    release: 'R1',
    input: form({ kind: z.enum(['recovery', 'food_day', 'session', 'trend']), ref: z.string().max(160) }),
    description: 'Show one screen as a read-only card with a link.',
  },
  escalate: {
    effect: 'show',
    runs: 'server',
    needs: [],
    light: true,
    kinds: [],
    release: 'R1',
    input: form({ kind: z.enum(['red_flag', 'crisis', 'eating']) }),
    description:
      'Use at once for symptoms that may need urgent care, thoughts of self-harm, or signs of an eating disorder. Reviewed help replaces your text.',
  },
});

export type CoachToolName = keyof typeof COACH_TOOLS;

const DROP = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'maxItems',
  'minLength',
  'maxLength',
  'example',
  'id',
  '$schema',
  'readOnly',
]);

/** Keeps the part of JSON Schema that strict tools accept. What is dropped is still checked by Zod afterwards. */
function forModel(node: unknown, defs: Readonly<Record<string, unknown>>): unknown {
  if (Array.isArray(node)) return node.map((x) => forModel(x, defs));
  if (!node || typeof node !== 'object') return node;
  if ('$ref' in node) return forModel(defs[String(node.$ref).replace('#/$defs/', '')], defs);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (DROP.has(key) || key === '$defs') continue;
    if (key === 'minItems') {
      if (value === 0 || value === 1) out[key] = value;
    } else if (key === 'properties') {
      out[key] = Object.fromEntries(Object.entries(value as object).map(([name, v]) => [name, forModel(v, defs)]));
    } else out[key] = forModel(value, defs);
  }
  return out;
}

/**
 * The `tools` array for the Messages API, in a fixed order so prompt caching works.
 * Models before 5.6, the lighter one included, take at most 20 strict tools and 16 nullable fields in
 * them. For those only the proposals are strict; the rest is still checked by Zod here.
 */
export function modelTools({
  route = 'full',
  lighterModel = false,
  allowed = () => true,
}: { route?: 'full' | 'light'; lighterModel?: boolean; allowed?: (name: CoachToolName, tool: CoachTool) => boolean } = {}) {
  return (Object.entries(COACH_TOOLS) as [CoachToolName, CoachTool][])
    .filter(([name, tool]) => (route === 'full' || tool.light) && allowed(name, tool))
    .map(([name, tool]) => {
      const json = z.toJSONSchema(tool.input, { io: 'input' });
      return {
        name,
        description: tool.description,
        ...((!lighterModel || tool.effect === 'propose') && { strict: true }),
        input_schema: forModel(json, (json.$defs ?? {}) as Record<string, unknown>),
      };
    });
}
