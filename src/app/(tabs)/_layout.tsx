import { router, Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AddIcon, CoachIcon, Icon, ProgressIcon, TodayIcon, YouIcon, type IconComponent } from '@/ui/kit';
import { radius, size, usePalette } from '@/ui/theme';

function tabIcon(icon: IconComponent) {
  function TabIcon({ focused }: { focused: boolean }) {
    return <Icon icon={icon} color={focused ? 'ink' : 'muted'} />;
  }
  return TabIcon;
}

/** The center button opens the log sheet instead of a screen. */
function LogButton() {
  const p = usePalette();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        onPress={() => router.push('/add')}
        accessibilityRole="button"
        accessibilityLabel="Log food, a lift, a run or water"
        hitSlop={8}
        style={({ pressed }) => ({
          width: size.logButton,
          height: size.logButton,
          borderRadius: radius.pill,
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

/** Today, Progress, log, Coach, You. Settings live under You, grouped by area. */
export default function TabsLayout() {
  const p = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.ink,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.page, borderTopColor: p.hairline },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: tabIcon(TodayIcon) }} />
      <Tabs.Screen name="trends" options={{ title: 'Progress', tabBarIcon: tabIcon(ProgressIcon) }} />
      <Tabs.Screen name="log" options={{ title: 'Log', tabBarButton: () => <LogButton /> }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach', tabBarIcon: tabIcon(CoachIcon) }} />
      <Tabs.Screen name="you" options={{ title: 'You', tabBarIcon: tabIcon(YouIcon) }} />
    </Tabs>
  );
}
