import { Stack } from 'expo-router';

import { Screen } from '@/ui/components';
import { ExportPage } from '@/ui/settings/privacy/ExportPage';

export default function ExportScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Export everything' }} />
      <Screen>
        <ExportPage />
      </Screen>
    </>
  );
}
