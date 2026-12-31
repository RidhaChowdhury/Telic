import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useLog } from '@/state/LogContext';

import { Screen } from './components';
import { Button, Text } from './kit';
import { usePalette } from './theme';

/**
 * Holds the app back until the log on this phone was read, so that nothing shows or acts on an empty one. Reading takes
 * a moment, so the wait is a plain page. When it cannot be read, the page says why and offers to try again.
 */
export function LogGate({ children }: { children: ReactNode }) {
  const { ready, problem, openAgain } = useLog();
  const p = usePalette();
  if (ready) return children;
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
