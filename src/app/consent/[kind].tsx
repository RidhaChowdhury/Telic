import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/ui/components';
import { ASK_TEXT, isAsked } from '@/ui/consent/askText';
import { BackupAsk } from '@/ui/consent/BackupAsk';
import { BACKUP_TEXT } from '@/ui/consent/backupText';
import { KindAsk } from '@/ui/consent/KindAsk';

/** Asked before a kind of data leaves the phone. */
export default function ConsentScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  if (kind !== 'backup' && !isAsked(kind)) return <Redirect href="/" />;
  // Opened from a link there is nothing to go back to.
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/settings/[area]', params: { area: kind === 'backup' ? 'account' : 'privacy' } });
  };
  return (
    <>
      <Stack.Screen options={{ title: isAsked(kind) ? ASK_TEXT.kinds[kind].title : BACKUP_TEXT.title }} />
      <Screen>{isAsked(kind) ? <KindAsk kind={kind} onClose={close} /> : <BackupAsk onClose={close} />}</Screen>
    </>
  );
}
