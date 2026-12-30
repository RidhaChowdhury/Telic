import { Redirect, router, Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useHealth } from '@/state/HealthContext';
import { AddIcon, Icon } from '@/ui/kit';
import { radius, size, space, type, usePalette, weight } from '@/ui/theme';

/** Tabs are words only. Without this the navigator draws its missing-icon mark. */
const noIcon = () => null;

/** The center button opens the log sheet instead of a screen. */
function LogButton() {
  const p = usePalette();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        onPress={() => router.push('/add')}
        testID="log-button"
        accessibilityRole="button"
        accessibilityLabel="Log food, a lift, a run or water"
        hitSlop={8}
        style={({ pressed }) => ({
          width: size.button,
          height: size.tap,
          borderRadius: radius.m,
          backgroundColor: p.ink,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon icon={AddIcon} color="page" />
      </Pressable>
    </View>
  );
}

/** Today, Progress, log, Crew, You (spec, Dec 20). The coach lives on Today. Settings live under You, grouped by area. */
export default function TabsLayout() {
  const p = usePalette();
  const { settingsReady, settings } = useHealth();
  // First launch (or never finished): onboarding before anything reads Health.
  if (settingsReady && !settings.onboardedAt) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.ink,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.page, borderTopColor: p.hairline },
        tabBarIcon: noIcon,
        tabBarIconStyle: { display: 'none' },
        // The navigator top-aligns an item, so the margin centres the word.
        tabBarLabelStyle: { ...type.caption, fontWeight: weight.strong, marginTop: space.gap },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="trends" options={{ title: 'Progress' }} />
      <Tabs.Screen name="log" options={{ title: 'Log', tabBarButton: () => <LogButton /> }} />
      <Tabs.Screen name="crew" options={{ title: 'Crew' }} />
      <Tabs.Screen name="you" options={{ title: 'You' }} />
    </Tabs>
  );
}
