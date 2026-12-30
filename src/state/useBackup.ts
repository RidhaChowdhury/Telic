import { useCallback, useState } from 'react';

import { loadAccount, signInWithApple } from '@/data/account';
import { backendConfigured } from '@/data/api';

import { backupAgreed, backupLine } from './backup';
import { useLog } from './LogContext';

export { BACKUP_WORDING, backupLine } from './backup';

const NOT_LINKED = 'Sign in did not finish. Check your connection and try again. Nothing was backed up.';
const NOT_RESTORED = 'Telic could not check for an earlier backup. Try again. Nothing was sent.';
const NO_SERVER = 'Backup is not available in this version. Everything stays on this iPhone.';

const time = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** Back up to Telic: where it stands, saying yes and stopping. */
export function useBackup(): {
  line: string;
  agreed: boolean;
  /** An earlier version backed up without asking, and that copy may still be on the server. `stop` deletes it. */
  older: boolean;
  busy: boolean;
  error: string | null;
  /** True once the yes is stored. False when it was cancelled or did not work; then nothing is stored. */
  agree: () => Promise<boolean>;
  stop: () => void;
} {
  const { state, syncError, answerBackup, restoreFromServer } = useLog();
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
      const saved = await loadAccount();
      const account = saved?.linked ? saved : await signInWithApple();
      if (!account) return false; // Cancelled, which is an answer and not an error.
      if (!account.linked) {
        setError(NOT_LINKED);
        return false;
      }
      // Before the yes: this phone sends everything it has after it, and would write over the good copy.
      if ((await restoreFromServer()) === 'failed') {
        setError(NOT_RESTORED);
        return false;
      }
      answerBackup(true);
      return true;
    } catch {
      setError(NOT_LINKED);
      return false;
    } finally {
      setBusy(false);
    }
  }, [answerBackup, restoreFromServer]);

  const stop = useCallback(() => {
    setError(null);
    answerBackup(false);
  }, [answerBackup]);

  const agreed = backupAgreed(state);
  const older = !agreed && state.lastSyncAt !== null;
  return { line: backupLine(state, syncError !== null, time), agreed, older, busy, error, agree, stop };
}
