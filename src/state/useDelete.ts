import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadAccount, newAppleCode, signInWithApple } from '@/data/account';
import { deleteAccount, forgetToken, getMe } from '@/data/api';
import { keepDeleting, readDeleting } from '@/data/deleting';
import { wipeBesideTheLog } from '@/data/wipe';
import { clearExports } from '@/native/shareFile';
import { cancelRestAlert } from '@/native/restAlerts';

import { deleteEverything, type DeleteEnd } from './deleteAll';
import { useHealth } from './HealthContext';
import { useLogActions } from './LogContext';

/** The plan as the server last said it, for the words about money. 'unknown': it could not be asked. */
export type Plan = Exclude<Awaited<ReturnType<typeof getMe>>, string>['state'] | 'unknown';

/** Delete everything: what the server says about the plan, the delete itself, and starting anew after it. */
export function useDelete() {
  const { stopSending, withoutSync, eraseLog } = useLogActions();
  const { updateSettings } = useHealth();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState<DeleteEnd | null>(null);

  useFocusEffect(
    useCallback(() => {
      let gone = false;
      getMe()
        .then((me) => (me === 'no_token' ? 'none' : me === 'unknown' ? 'unknown' : me.state))
        .catch(() => 'unknown' as const)
        .then((state) => !gone && setPlan(state));
      return () => {
        gone = true;
      };
    }, []),
  );

  const remove = useCallback(async () => {
    setBusy(true);
    setEnd(null);
    try {
      setEnd(
        await withoutSync(() =>
          deleteEverything({
            me: getMe,
            account: loadAccount,
            pending: readDeleting,
            keep: keepDeleting,
            forgetToken,
            signIn: signInWithApple,
            code: newAppleCode,
            remove: deleteAccount,
            stopSending,
            wipe: async () => {
              await eraseLog();
              await cancelRestAlert();
              await clearExports();
              await wipeBesideTheLog();
            },
          }),
        ),
      );
    } finally {
      setBusy(false);
    }
  }, [withoutSync, stopSending, eraseLog]);

  /** The settings in memory are still the old ones. With the new ones the app opens at its first screen. */
  const startAgain = useCallback(
    () => updateSettings({ sleepNeedMin: 8 * 60, useDemoData: false, healthConnected: false, onboardedAt: null }),
    [updateSettings],
  );

  return { plan, busy, end, remove, startAgain };
}
