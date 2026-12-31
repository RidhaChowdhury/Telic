import { useCallback, useState } from 'react';

import { loadAccount, signInWithApple } from '@/data/account';
import { backendConfigured } from '@/data/api';

import { askForYes, backupAgreed, backupLine } from './backup';
import { useLog, useLogActions } from './LogContext';

export { BACKUP_WORDING, backupLine } from './backup';

const NOT_LINKED = 'Sign in did not finish. Check your connection and try again. Nothing was backed up.';
const NOT_RESTORED = 'Telic could not check for an earlier backup. Try again. Nothing was sent.';
const NO_SERVER = 'Backup is not available in this version. Everything stays on this iPhone.';

const time = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** Back up to Telic: where it stands, saying yes and stopping. */
export function useBackup(): {
  line: string;
  agreed: boolean;
  /** No yes on this phone, but the server may hold a copy: from an earlier version, or from another phone. `stop` deletes it. */
  copy: boolean;
  busy: boolean;
  error: string | null;
  /** True once the yes is stored. False when it was cancelled or did not work; then nothing is stored. */
  agree: () => Promise<boolean>;
  stop: () => void;
} {
  const { answerBackup, tellAnswers, restoreFromServer } = useLogActions();
  // Each of these is a line or a yes, so a screen that shows them is drawn again only when what it says changes.
  const line = useLog((s) => backupLine(s.log, s.syncError !== null, time));
  const agreed = useLog((s) => backupAgreed(s.log));
  const copy = useLog((s) => !backupAgreed(s.log) && s.log.lastSyncAt !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agree = useCallback(async () => {
    setError(null);
    if (!backendConfigured()) {
      setError(NO_SERVER);
      return false;
    }
    setBusy(true);
    try {
      const end = await askForYes({
        saved: loadAccount,
        tellNo: tellAnswers,
        signIn: signInWithApple,
        restore: restoreFromServer,
        storeYes: () => answerBackup(true),
      });
      // Cancelled is an answer and not an error.
      if (end === 'not_linked') setError(NOT_LINKED);
      if (end === 'not_restored') setError(NOT_RESTORED);
      return end === 'agreed';
    } catch {
      setError(NOT_LINKED);
      return false;
    } finally {
      setBusy(false);
    }
  }, [answerBackup, tellAnswers, restoreFromServer]);

  const stop = useCallback(() => {
    setError(null);
    answerBackup(false);
  }, [answerBackup]);

  return { line, agreed, copy, busy, error, agree, stop };
}
