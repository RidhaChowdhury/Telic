import { Stack } from 'expo-router';

import { Screen } from '@/ui/components';
import { DeletePage } from '@/ui/settings/privacy/DeletePage';

export default function DeleteScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Delete everything' }} />
      <Screen>
        <DeletePage />
      </Screen>
    </>
  );
}
