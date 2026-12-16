import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { HealthProvider } from '@/state/HealthContext';

export default function RootLayout() {
  return (
    <HealthProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </HealthProvider>
  );
}
