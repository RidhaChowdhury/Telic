import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { HealthProvider } from '@/state/HealthContext';
import { LogProvider } from '@/state/LogContext';
import { TamaguiProvider } from '@/ui/kit';
import { config } from '@/ui/tamagui.config';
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
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="recovery" options={{ title: 'Recovery' }} />
      <Stack.Screen name="coach" options={{ title: 'Coach' }} />
      <Stack.Screen name="food" options={{ title: 'Log food' }} />
      <Stack.Screen name="scan" options={{ title: 'Scan barcode', presentation: 'modal' }} />
      <Stack.Screen name="workout" options={{ title: 'Workout', gestureEnabled: false }} />
      <Stack.Screen
        name="add"
        options={{
          title: 'Log',
          presentation: 'formSheet',
          sheetAllowedDetents: 'fitToContents',
          sheetGrabberVisible: true,
          headerShown: false,
        }}
      />
      <Stack.Screen name="settings/[area]" options={{ title: '' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <TamaguiProvider config={config} defaultTheme={scheme}>
      <HealthProvider>
        <LogProvider>
          <StatusBar style="auto" />
          <RootStack />
        </LogProvider>
      </HealthProvider>
    </TamaguiProvider>
  );
}
