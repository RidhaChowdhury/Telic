import type { Amount, EntryInHealth } from '@/domain/health/writes';

/** For the web: there is no Apple Health to write to, so nothing waits for it. The real one is write.ios.ts. */
export const isInHealth = async (_id: string, _may: readonly Amount[]): Promise<boolean | null> => false;
export const putInHealth = async (_id: string, _may: readonly Amount[], _entry: EntryInHealth | null): Promise<boolean> => true;
