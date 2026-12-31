import type { LogState } from '@/data/logModel';
import type { Program } from '@/domain/lifting/types';
import type { DayKey } from '@/domain/types';

export const checkOn = (s: Pick<LogState, 'checks'>, day: DayKey) => s.checks.find((c) => c.day === day) ?? null;
export const activeProgram = (s: Pick<LogState, 'programs' | 'lifting'>): Program | null =>
  s.programs.find((p) => p.id === s.lifting.activeProgramId) ?? s.programs[0] ?? null;
export const openSession = (s: Pick<LogState, 'sessions'>) => s.sessions.find((x) => x.endedAt === null) ?? null;
