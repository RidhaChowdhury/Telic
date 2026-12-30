import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { disconnectGoogle, googleConnection, signInWithGoogle, type GoogleConnection } from '@/data/googleAuth';
import { AccountNotLinked, checkAccount, fetchHrv, googleProblem } from '@/data/googleHealth';
import { addDays, dayKey, startOfDay } from '@/domain/dates';
import { useHealth } from '@/state/HealthContext';

import { Button, Column, Text } from '../kit';
import { Setting } from './rows';

const STATE: Record<GoogleConnection, string> = { 'not-set-up': 'Not in this build', off: 'Off', on: 'On', expired: 'Ended' };
const CHECK_DAYS = 30;

/** Fitbit HRV, straight from Google. Everything else from a Fitbit arrives through Apple Health. */
export function GoogleHealthRow() {
  const { refresh, settings } = useHealth();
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

  return (
    <Setting
      label="Google Health"
      detail="Adds overnight HRV from a Fitbit. Resting heart rate, sleep, steps and workouts come through Apple Health."
      control={
        <Text variant="strong">
          {!ios ? 'iOS only' : connection === 'on' && settings.useDemoData ? 'Paused' : connection ? STATE[connection] : ''}
        </Text>
      }
    >
      {shown ? (
        <Text variant="small" testID="google-health-message">
          {shown}
        </Text>
      ) : null}
      {connection === 'off' || connection === 'expired' ? (
        <Column>
          <Button
            kind="secondary"
            title={busy ? 'Connecting' : connection === 'expired' ? 'Connect again' : 'Connect Google Health'}
            disabled={busy}
            onPress={connect}
            testID="google-health-connect"
          />
        </Column>
      ) : null}
      {connection === 'on' ? (
        <Column>
          <Button kind="secondary" title="Disconnect" disabled={busy} onPress={disconnect} testID="google-health-disconnect" />
        </Column>
      ) : null}
    </Setting>
  );
}
