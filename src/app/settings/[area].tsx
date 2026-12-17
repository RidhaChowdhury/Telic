import { Redirect, Stack, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/ui/components';
import { AREAS, AreaBody, isAreaId } from '@/ui/settings/areas';

/** One settings area, opened from the You tab. */
export default function SettingsArea() {
  const { area } = useLocalSearchParams<{ area: string }>();
  if (!isAreaId(area)) return <Redirect href="/you" />;
  const title = AREAS.find((a) => a.id === area)?.title ?? '';
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen>
        <AreaBody id={area} />
      </Screen>
    </>
  );
}
