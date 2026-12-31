import type { z } from 'zod';

import { CoachMemory, PlanChange } from '@/contracts/entities/coach';

/** What the coach remembers about people who do not exist. The shapes are CoachMemory and PlanChange in src/contracts. */
export type Memory = z.infer<typeof CoachMemory>;

export const memory = (id: string, text: string, rest: Partial<Memory> = {}): Memory =>
  CoachMemory.parse({
    id,
    kind: 'fact',
    text,
    from: 'said',
    messageId: null,
    createdAt: '2026-12-20T18:00:00.000Z',
    lastUsedAt: '2026-12-29T18:00:00.000Z',
    until: null,
    status: 'live',
    replaces: null,
    ...rest,
  });

export const EARLY = memory('m1', 'Trains at 06:00, before work');
export const SHOULDER = memory('m2', 'Left shoulder flares with heavy pressing', { kind: 'constraint' });
/** Its last day is the day of the race. */
export const RACE = memory('m3', 'Race on Mar 14', { kind: 'event', until: '2027-03-14' });
export const NUMBERS = memory('m4', 'Wants the numbers behind every call', { kind: 'preference', from: 'fixed' });
export const SLEEP = memory('m5', 'Sleeps under 6h 30m most Thursdays', { kind: 'pattern', from: 'pattern' });
export const KETTLEBELL = memory('m6', 'Has one 16 kg kettlebell at home', {
  status: 'older',
  lastUsedAt: '2026-05-01T18:00:00.000Z',
});
/** One of every kind and of every way it came about. The last one is under Older. */
export const ONE_OF_EACH: readonly Memory[] = [EARLY, SHOULDER, RACE, NUMBERS, SLEEP, KETTLEBELL];

/** The card in the chat that a memory came with. It holds a whole copy of it. */
export const cardOf = (id: string, kept: Memory) =>
  PlanChange.parse({
    id,
    at: kept.createdAt,
    by: 'coach',
    area: 'memory',
    tool: 'memory',
    input: { op: 'remember', kind: kept.kind, text: kept.text, expiresDays: null, memoryId: null },
    summary: kept.text,
    why: null,
    permission: 'ask',
    status: 'applied',
    decidedAt: kept.createdAt,
    putBackAt: null,
    after: [{ kind: 'coach_memory', id: kept.id, body: kept }],
    before: [{ kind: 'coach_memory', id: kept.id, body: null }],
  });
