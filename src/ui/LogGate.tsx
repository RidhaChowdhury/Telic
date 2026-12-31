import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLog, useLogActions } from '@/state/LogContext';

import { Screen } from './components';
import { Button, Text } from './kit';
import { space, usePalette } from './theme';

/**
 * Holds the app back until the log on this phone was read, so that nothing shows or acts on an empty one. Reading takes
 * a moment, so the wait is a plain page. When it cannot be read, the page says why and offers to try again. When a
 * change could not be saved later on, the app stays and says so under it.
 */
export function LogGate({ children }: { children: ReactNode }) {
  const ready = useLog((s) => s.ready);
  const problem = useLog((s) => s.problem);
  const unsaved = useLog((s) => s.unsaved);
  const { openAgain, saveNow } = useLogActions();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // The frame around the app is always there, so the screens are not started anew when the notice comes or goes.
  if (ready)
    return (
      <View style={{ flex: 1 }}>
        {children}
        {unsaved ? (
          <View
            testID="log-unsaved"
            style={{
              backgroundColor: p.page,
              borderTopWidth: 1,
              borderTopColor: p.hairline,
              gap: space.s,
              padding: space.m,
              paddingBottom: space.m + insets.bottom,
            }}
          >
            <Text aria-live="polite" testID="log-unsaved-words">
              {unsaved}
            </Text>
            <Button title="Save now" onPress={saveNow} testID="log-save-now" />
          </View>
        ) : null}
      </View>
    );
  if (!problem) return <View style={{ flex: 1, backgroundColor: p.page }} testID="log-opening" />;
  return (
    <Screen>
      <Text aria-live="polite" testID="log-problem">
        {problem}
      </Text>
      <Button title="Try again" onPress={openAgain} testID="log-try-again" />
    </Screen>
  );
}
