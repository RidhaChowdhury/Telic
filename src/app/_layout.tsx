import { router, Stack, useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, View } from 'react-native';

import { HealthWrites } from '@/state/health';
import { HealthProvider } from '@/state/HealthContext';
import { LogProvider } from '@/state/LogContext';
import { WorkoutEffects } from '@/state/WorkoutEffects';
import { closeSheet, SheetFrame, TamaguiProvider, useFontsReady } from '@/ui/kit';
import { LogGate } from '@/ui/LogGate';
import { config } from '@/ui/tamagui.config';
import { type, usePalette } from '@/ui/theme';
import { motion } from '@/ui/tokens';

/** Routes drawn as a sheet over the screen before them. Water opens over the + sheet, which stays to come back to. */
const SHEETS = ['add', 'add/water'];
const sheet = {
  // The screen behind fades to dim. The sheet itself comes up from the bottom (SheetFrame).
  animation: 'fade',
  animationDuration: motion.fadeMs,
  headerShown: false,
  contentStyle: { backgroundColor: 'transparent' },
} as const;

function AsSheet({ children, onSheet }: { children: ReactNode; onSheet: boolean }) {
  const focused = useIsFocused();
  return (
    <SheetFrame onClose={() => closeSheet(router)} dim={!onSheet} covered={!focused}>
      {children}
    </SheetFrame>
  );
}

function RootStack() {
  const p = usePalette();
  return (
    <Stack
      screenLayout={({ children, route, navigation }) => {
        if (!SHEETS.includes(route.name)) return children;
        const { routes } = navigation.getState();
        const below = routes[routes.findIndex((r: { key: string }) => r.key === route.key) - 1];
        return <AsSheet onSheet={!!below && SHEETS.includes(below.name)}>{children}</AsSheet>;
      }}
      screenOptions={{
        headerStyle: { backgroundColor: p.page },
        headerTintColor: p.ink,
        headerTitleStyle: { fontFamily: type.bodyStrong.fontFamily, fontWeight: type.bodyStrong.fontWeight },
        headerBackTitleStyle: { fontFamily: type.body.fontFamily },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: p.page },
        headerBackTitle: 'Back',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="recovery" options={{ title: 'Recovery' }} />
      <Stack.Screen name="food" options={{ title: 'Log food' }} />
      <Stack.Screen name="scan" options={{ title: 'Scan barcode', presentation: 'modal' }} />
      <Stack.Screen name="workout" options={{ title: 'Workout', gestureEnabled: false }} />
      <Stack.Screen name="lift/index" options={{ title: 'Lift' }} />
      <Stack.Screen name="lift/history" options={{ title: 'History' }} />
      <Stack.Screen name="lift/workout" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="lift/rest" options={{ title: 'Rest', presentation: 'modal' }} />
      <Stack.Screen name="lift/picker" options={{ title: 'Add exercise', presentation: 'modal' }} />
      <Stack.Screen name="lift/create" options={{ title: 'Create exercise', presentation: 'modal' }} />
      <Stack.Screen name="lift/exercise/[id]" options={{ title: '' }} />
      <Stack.Screen name="lift/summary/[id]" options={{ title: 'Finished', gestureEnabled: false, headerBackVisible: false }} />
      <Stack.Screen name="lift/routines" options={{ title: 'All routines' }} />
      <Stack.Screen name="lift/routine/[id]" options={{ title: 'Routine' }} />
      <Stack.Screen name="lift/program/[id]" options={{ title: 'Program' }} />
      <Stack.Screen name="lift/import" options={{ title: 'Import workouts' }} />
      <Stack.Screen name="add" options={{ title: 'Log', presentation: 'transparentModal', ...sheet }} />
      {/* Opened from the + sheet, which stays underneath so Back returns to it. */}
      <Stack.Screen name="add/water" options={{ title: 'Water', presentation: 'transparentModal', ...sheet }} />
      <Stack.Screen name="consent/[kind]" options={{ title: 'Back up', presentation: 'modal' }} />
      <Stack.Screen name="settings/[area]" options={{ title: '' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const p = usePalette();
  const fontsReady = useFontsReady();
  // Plain paper for the moment the fonts take, so text never appears in one typeface and jumps to another.
  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: p.page }} />;
  return (
    <TamaguiProvider config={config} defaultTheme={scheme}>
      <HealthProvider>
        <LogProvider>
          <StatusBar style="auto" />
          {/* Screens and workout effects start with the log as it is on this phone, never with an empty one. */}
          <LogGate>
            <RootStack />
            <WorkoutEffects />
            <HealthWrites />
          </LogGate>
        </LogProvider>
      </HealthProvider>
    </TamaguiProvider>
  );
}
