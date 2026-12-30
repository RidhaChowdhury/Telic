import { BACKUP_KINDS, hasYes, syncableIds, type LogState } from './logStore';

/** Version of the text on the backup screen. Change it with the text: it is stored with the answer. */
export const BACKUP_WORDING = '2026-12-30';

const NOT_BACKED_UP = 'Not backed up. Everything is on this iPhone.';

export const backupAgreed = (s: LogState) => BACKUP_KINDS.some((k) => hasYes(s, k));

/** The backup line in Account and on You. It may say "Backed up" only when nothing is left to send. */
export function backupLine(s: LogState, failed: boolean, time: (iso: string) => string): string {
  if (!backupAgreed(s)) return s.lastSyncAt ? `${NOT_BACKED_UP} An older copy may still be on Telic's server.` : NOT_BACKED_UP;
  if (failed) return 'Backup did not go through. Telic tries again by itself.';
  const waiting = Object.keys(s.consentOutbox).length > 0 || syncableIds(s).length > 0;
  return waiting || !s.lastSyncAt ? 'Waiting to back up.' : `Backed up. Last backup ${time(s.lastSyncAt)}.`;
}
