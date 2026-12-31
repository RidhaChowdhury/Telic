import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import type { ConsentKind } from '@/contracts/consent';
import { loadAccount, signInWithApple } from '@/data/account';
import { switchKinds } from '@/domain/consent';

import { askForYes } from './backup';
import { useLog, useLogActions } from './LogContext';
import { BACKUP_KINDS, hasYes } from './logStore';

export const isBackupKind = (kind: ConsentKind) => (BACKUP_KINDS as readonly ConsentKind[]).includes(kind);

/** The switches under Sent to Telic: what is on, whether it can be turned on, and what a tap does. */
export function usePrivacy() {
  const { answerKind, tellAnswers, restoreFromServer } = useLogActions();
  const consents = useLog((s) => s.log.consents);
  /** A no that the server has not heard yet. */
  const waiting = useLog((s) => Object.keys(s.log.consentOutbox).some((k) => !hasYes(s.log, k as ConsentKind)));
  const failed = useLog((s) => s.syncError !== null);
  /** Signed in with Apple. Null until that was read from the phone. */
  const [linked, setLinked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<ConsentKind | null>(null);
  const [problem, setProblem] = useState<'not_restored' | 'not_linked' | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadAccount().then((a) => setLinked(a?.linked === true));
    }, []),
  );

  const rows = useMemo(() => switchKinds(consents).map((kind) => ({ kind, on: consents[kind]?.granted === true })), [consents]);

  /** A yes to backup has the same order everywhere: what the server keeps comes back first. */
  const flip = useCallback(
    async (kind: ConsentKind, on: boolean) => {
      setProblem(null);
      if (!on || !isBackupKind(kind)) return answerKind(kind, on);
      setBusy(kind);
      try {
        const end = await askForYes({
          saved: loadAccount,
          tellNo: tellAnswers,
          signIn: signInWithApple,
          restore: restoreFromServer,
          storeYes: () => answerKind(kind, true),
        });
        if (end === 'not_linked' || end === 'not_restored') setProblem(end);
      } catch {
        setProblem('not_linked');
      } finally {
        setBusy(null);
      }
    },
    [answerKind, tellAnswers, restoreFromServer],
  );

  return { rows, linked, busy, problem, waiting, failed, flip };
}
