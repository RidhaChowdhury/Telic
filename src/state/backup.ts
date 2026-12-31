import { BACKUP_KINDS, hasYes, refusedLine, unsentIds, type LogState } from './logStore';

/** Version of the text on the backup screen. Change it with the text: it is stored with the answer. */
export const BACKUP_WORDING = '2026-12-30';

const NOT_BACKED_UP = 'Not backed up. Everything is on this iPhone.';

/**
 * A yes to backup, in the one order that is safe: signed in, then what is on the server comes back, then the yes. The
 * yes sends everything on this phone, so given earlier it would write over the good copy.
 *
 * A no that waits to be sent was about this phone's own copy. Told after the sign-in, it would delete the person's.
 */
export async function askForYes<A extends { readonly linked: boolean }>(steps: {
  saved: () => Promise<A | null>;
  /** Sends the answers that wait. False when the server did not get them. */
  tellNo?: () => Promise<boolean>;
  signIn: () => Promise<A | null>;
  restore: () => Promise<'restored' | 'nothing' | 'failed'>;
  storeYes: () => void;
}): Promise<'agreed' | 'cancelled' | 'not_linked' | 'not_restored'> {
  const saved = await steps.saved();
  if (!saved?.linked && steps.tellNo && !(await steps.tellNo())) return 'not_linked';
  const account = saved?.linked ? saved : await steps.signIn();
  if (!account) return 'cancelled';
  if (!account.linked) return 'not_linked';
  if ((await steps.restore()) === 'failed') return 'not_restored';
  steps.storeYes();
  return 'agreed';
}

/** True once the server has every answer. The first sync may be one that was already on its way, so it gets a second. */
export async function answersTold(waiting: () => boolean, sync: () => Promise<void>): Promise<boolean> {
  for (let i = 0; i < 2 && waiting(); i += 1) await sync();
  return !waiting();
}

export const backupAgreed = (s: LogState) => BACKUP_KINDS.some((k) => hasYes(s, k));

/** True when the backup line says that everything is there, and so a new iPhone would get it all back. */
export const allBackedUp = (s: LogState, failed: boolean) => backupLine(s, failed, () => '').startsWith('Backed up.');

/** The backup line in Account and on You. It may say "Backed up" only when nothing is left to send. */
export function backupLine(s: LogState, failed: boolean, time: (iso: string) => string): string {
  if (!backupAgreed(s)) return s.lastSyncAt ? `${NOT_BACKED_UP} A copy may still be on Telic's server.` : NOT_BACKED_UP;
  if (failed) return 'Backup did not go through. Telic tries again by itself.';
  const waiting = Object.keys(s.consentOutbox).length > 0 || unsentIds(s).length > 0;
  if (waiting) return 'Waiting to back up.';
  // What the server refused is not waiting for anything, so it is named in place of a wait that would never end.
  return refusedLine(s) ?? (s.lastSyncAt ? `Backed up. Last backup ${time(s.lastSyncAt)}.` : 'Waiting to back up.');
}
