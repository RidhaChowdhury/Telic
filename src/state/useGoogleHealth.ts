import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { disconnectGoogle, googleConnection, signInWithGoogle, type GoogleConnection } from '@/data/googleAuth';
import { AccountNotLinked, checkAccount, fetchHrv, googleProblem } from '@/data/googleHealth';
import { addDays, dayKey, startOfDay } from '@/domain/dates';

import { useHealth } from './HealthContext';

export type { GoogleConnection } from '@/data/googleAuth';

const CHECK_DAYS = 30;

/** The sign-in to Google Health: where it stands, connecting and disconnecting. */
export function useGoogleHealth(): {
  ios: boolean;
  /** Null until it was looked up. */
  connection: GoogleConnection | null;
  busy: boolean;
  /** What to say under the row, or null. */
  shown: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
} {
  const { refresh } = useHealth();
  const [connection, setConnection] = useState<GoogleConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ios = Platform.OS === 'ios';

  useEffect(() => {
    if (ios) googleConnection().then(setConnection, () => setConnection('off'));
  }, [ios]);

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await work());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Google Health did not answer.');
    }
    setConnection(await googleConnection().catch(() => 'off' as const));
    setBusy(false);
  };

  const connect = () =>
    run(async () => {
      if (!(await signInWithGoogle())) return null;
      try {
        await checkAccount();
      } catch (error) {
        // The wrong account will never work. Anything else may pass, so the sign-in is kept.
        if (error instanceof AccountNotLinked) await disconnectGoogle();
        else await refresh();
        throw error;
      }
      const from = startOfDay(addDays(dayKey(new Date()), -(CHECK_DAYS - 1)));
      const [found] = await Promise.allSettled([fetchHrv(from), refresh()]);
      if (found.status === 'rejected') throw found.reason;
      const nights = new Set(found.value.map((s) => dayKey(s.at))).size;
      return nights > 0
        ? `Found HRV for ${nights} of the last ${CHECK_DAYS} nights.`
        : 'Connected, but Google Health has no HRV yet. Fitbit records it on nights of 3 hours or more.';
    });

  const disconnect = () =>
    run(async () => {
      await disconnectGoogle();
      await refresh();
      return null;
    });

  // A failed load matters only while connected.
  const shown = message ?? (connection === 'on' ? googleProblem() : null);
  return { ios, connection, busy, shown, connect, disconnect };
}
