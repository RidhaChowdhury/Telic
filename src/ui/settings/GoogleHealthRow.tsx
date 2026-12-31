import { useHealth } from '@/state/HealthContext';
import { useGoogleHealth, type GoogleConnection } from '@/state/useGoogleHealth';

import { Button, Column, Text } from '../kit';
import { Setting } from './rows';

const STATE: Record<GoogleConnection, string> = { 'not-set-up': 'Not in this build', off: 'Off', on: 'On', expired: 'Ended' };

/** Fitbit HRV, straight from Google. Everything else from a Fitbit arrives through Apple Health. */
export function GoogleHealthRow() {
  const { settings } = useHealth();
  const { ios, connection, busy, shown, connect, disconnect } = useGoogleHealth();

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
