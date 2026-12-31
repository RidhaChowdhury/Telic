import { readProgress } from '@/data/restoreProgress';

/** How a restore ended, for the line about it. Null when the logs are back. */
export async function restoreEnd(end: 'restored' | 'nothing' | 'failed'): Promise<'none' | 'stopped' | 'offline' | null> {
  if (end === 'restored') return null;
  if (end === 'nothing') return 'none';
  return (await readProgress()).pages > 0 ? 'stopped' : 'offline';
}
