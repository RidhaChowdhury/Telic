import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/ui/components';
import { BackupAsk } from '@/ui/consent/BackupAsk';
import { BACKUP_TEXT } from '@/ui/consent/backupText';

/** Asked before a kind of data leaves the phone. Backup is the only question so far. */
export default function ConsentScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  if (kind !== 'backup') return <Redirect href="/" />;
  // Opened from a link there is nothing to go back to.
  const close = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/settings/[area]', params: { area: 'account' } });
  return (
    <>
      <Stack.Screen options={{ title: BACKUP_TEXT.title }} />
      <Screen>
        <BackupAsk onClose={close} />
      </Screen>
    </>
  );
}
