import { Redirect, router, Tabs } from 'expo-router';

import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { CoachIcon, ProgressIcon, TabBar, TodayIcon, YouIcon } from '@/ui/kit';

/** In the order of the bar. The + stands between the second and the third. */
const TABS = [
  { route: 'index', id: 'today', label: 'Today', icon: TodayIcon },
  { route: 'trends', id: 'progress', label: 'Progress', icon: ProgressIcon },
  { route: 'coach', id: 'coach', label: 'Coach', icon: CoachIcon },
  { route: 'you', id: 'you', label: 'You', icon: YouIcon },
] as const;

/** Today, Progress, +, Coach, You (docs/DECISIONS.md, X18). Settings live under You, grouped by area. */
export default function TabsLayout() {
  const { settingsReady, settings } = useHealth();
  const open = useLog((s) => openSession(s.log));
  // First launch (or never finished): onboarding before anything reads Health.
  if (settingsReady && !settings.onboardedAt) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <TabBar
          tabs={TABS.map((tab) => ({
            ...tab,
            onPress: () => {
              const route = state.routes.find((r) => r.name === tab.route);
              if (!route) return;
              // As the navigator's own bar does it, so a screen can still hear a tap on its tab.
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!event.defaultPrevented) navigateToTab(route.key);
            },
          }))}
          selected={TABS.find((tab) => tab.route === state.routes[state.index]?.name)?.id ?? 'today'}
          onAdd={() => router.push('/add')}
          running={open ? (open.kind === 'lift' ? 'workout' : 'session') : null}
        />
      )}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.route} name={tab.route} options={{ title: tab.label }} />
      ))}
      {/* Old addresses that draw nothing: the + and Crew. They have no place in the bar. */}
      <Tabs.Screen name="log" options={{ href: null }} />
      <Tabs.Screen name="crew" options={{ href: null }} />
    </Tabs>
  );
}
