import { z } from 'zod';

import { Count, DayKey, IsoTime, RecordId, ShortText, list } from '../common';

const May = z.enum(['ask', 'tell', 'never']);

/** Settings > Coach, from the coach lane. One record, so it moves as a whole. Intensity is in the profile, quiet hours in Notifications. */
export const CoachPrefs = z
  .object({
    enabled: z.boolean(),
    /** `blocked`: asks for something a safety rule forbids. Kept and shown, never sent to the model. */
    instructions: list(
      z.object({ id: RecordId, text: z.string().min(1).max(200), on: z.boolean(), blocked: ShortText.nullable() }),
      10,
    ),
    memoryEnabled: z.boolean(),
    /** ask = shows a card and waits. The default for everything. A goal never changes without a tap. */
    may: z.object({ foodLog: May, session: May, week: May, foodTarget: May, reminders: May, goal: z.enum(['ask', 'never']) }),
    see: z.object({
      recovery: z.boolean(),
      training: z.boolean(),
      food: z.boolean(),
      body: z.boolean(),
      places: z.boolean(),
      cycle: z.boolean(),
      photos: z.boolean(),
    }),
    tone: z.enum(['direct', 'plain', 'warm']),
    length: z.enum(['short', 'regular', 'detailed']),
    numbers: z.boolean(),
    reach: z.object({
      enabled: z.boolean(),
      maxPerDay: z.number().int().min(1).max(3),
      morning: z.boolean(),
      session: z.boolean(),
      weekly: z.boolean(),
      offTrack: z.boolean(),
      food: z.boolean(),
    }),
    keepHistory: z.enum(['forever', '1y', '90d']),
  })
  .meta({ id: 'CoachPrefs' });
export type CoachPrefs = z.infer<typeof CoachPrefs>;

/** Decided by the owner: direct, and always asks first. */
export const DEFAULT_COACH: CoachPrefs = {
  enabled: false,
  instructions: [],
  memoryEnabled: true,
  may: { foodLog: 'ask', session: 'ask', week: 'ask', foodTarget: 'ask', reminders: 'ask', goal: 'ask' },
  see: { recovery: true, training: true, food: true, body: true, places: false, cycle: false, photos: false },
  tone: 'direct',
  length: 'short',
  numbers: true,
  reach: { enabled: true, maxPerDay: 2, morning: true, session: true, weekly: true, offTrack: true, food: false },
  keepHistory: 'forever',
};

export const MemoryKind = z.enum(['fact', 'preference', 'constraint', 'pattern', 'event']);

/** Something the coach remembers. The person can read, fix and forget each one. At most 200 live. First on the cut list. */
export const CoachMemory = z
  .object({
    id: RecordId,
    kind: MemoryKind,
    text: z.string().min(1).max(120),
    /** said: in chat. fixed: the person corrected it. pattern: worked out by our code from the log. */
    from: z.enum(['said', 'fixed', 'pattern']),
    messageId: RecordId.nullable(),
    createdAt: IsoTime,
    lastUsedAt: IsoTime.nullable(),
    until: DayKey.nullable(),
    /** Forgetting deletes the record. older = not used for 180 days, or replaced. */
    status: z.enum(['live', 'older']),
    replaces: RecordId.nullable(),
  })
  .meta({ id: 'CoachMemory' });

const Written = z.object({ kind: z.string().max(40), id: RecordId, body: z.unknown().nullable() });
export const ChangeArea = z.enum(['foodLog', 'session', 'week', 'foodTarget', 'reminders', 'goal', 'memory']);

/**
 * One change to the plan, a target or the log, from the coach, the Monday check-in, a situation or
 * the person: the card in the chat. It does nothing while `status` is waiting. `before` is what
 * tapping its check puts back.
 */
export const PlanChange = z
  .object({
    id: RecordId,
    at: IsoTime,
    by: z.enum(['coach', 'check-in', 'situation', 'you']),
    area: ChangeArea,
    /** The coach tool that proposed it, with its checked input. Null for the others. */
    tool: z.string().max(60).nullable(),
    input: z.unknown().nullable(),
    summary: ShortText,
    why: z.string().max(200).nullable(),
    /** What the person allowed when it was proposed. tell = it was applied at once. */
    permission: z.enum(['ask', 'tell']),
    status: z.enum(['waiting', 'applied', 'put-back', 'declined', 'failed', 'overtaken', 'expired']),
    decidedAt: IsoTime.nullable(),
    putBackAt: IsoTime.nullable(),
    /** Whole records, checked with the same contracts as every other change. Null body = delete. */
    after: list(Written, 60),
    /** The same records before the change. Null body = it did not exist. */
    before: list(Written, 60),
  })
  .meta({ id: 'PlanChange' });

/** One message in the one chat. */
export const CoachMessage = z
  .object({
    id: RecordId,
    at: IsoTime,
    turnId: RecordId.nullable(),
    from: z.enum(['you', 'coach', 'system']),
    kind: z.enum(['text', 'tool', 'card', 'safety', 'note']),
    text: z.string().max(4000),
    about: z.object({ kind: ShortText, id: z.string().max(200), label: ShortText }).nullable(),
    /** The PlanChange shown as a card here. */
    changeId: RecordId.nullable(),
    /** What a finished lookup read, as the name and value pairs its line opens to. */
    facts: list(z.tuple([ShortText, ShortText]).readonly(), 30).optional(),
    /** How it was written, or that the coach wrote first. */
    origin: z.enum(['typed', 'voice', 'chip', 'reach']).nullable(),
    reach: z
      .object({ kind: ShortText, place: Count.max(3) })
      .nullable()
      .optional(),
    /** Who answered. rules = no model at all. */
    tier: z.enum(['full', 'lighter', 'rules']).nullable(),
    status: z.enum(['sent', 'queued', 'failed', 'stopped']),
    /** A photo stays in a file on this phone. It is never in the backup. */
    photo: ShortText.nullable().optional(),
  })
  .meta({ id: 'CoachMessage' });

/** What the turns that no longer fit came to. Rewritten every 20 messages. */
export const CoachSummary = z
  .object({ throughMessageId: RecordId, text: z.string().max(2400), madeAt: IsoTime })
  .meta({ id: 'CoachSummary' });
