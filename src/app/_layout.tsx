import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { HealthProvider } from '@/state/HealthContext';
import { LogProvider } from '@/state/LogContext';
import { usePalette } from '@/ui/theme';

function RootStack() {
  const p = usePalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.page },
        headerTintColor: p.ink,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: p.page },
        headerBackTitle: 'Back',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="recovery" options={{ title: 'Recovery' }} />
      <Stack.Screen name="food" options={{ title: 'Log food' }} />
      <Stack.Screen name="scan" options={{ title: 'Scan barcode', presentation: 'modal' }} />
      <Stack.Screen name="workout" options={{ title: 'Workout', gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <HealthProvider>
      <LogProvider>
        <StatusBar style="auto" />
        <RootStack />
      </LogProvider>
    </HealthProvider>
  );
}
