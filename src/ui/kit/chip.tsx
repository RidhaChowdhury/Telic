import type { ReactNode } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useTheme } from 'tamagui';

import { motion, radius, size, space } from '../tokens';
import { Text } from './index';

/** One of many that can be on together: a muscle, a kind of equipment, a sport. On is an ink fill. */
export function Chip({
  label,
  on,
  onPress,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: size.tap,
        minWidth: size.tap,
        paddingHorizontal: space.row,
        borderRadius: radius.m,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: (on ? t.ink?.val : t.tone?.val) as string,
        opacity: pressed ? motion.pressOpacity : 1,
      })}
    >
      <Text variant="label" tone={on ? 'onInk' : 'ink'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Chips in one line that scrolls sideways, out to the screen's edges. At large text they stay one line and scroll. */
export function ChipRow({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      testID={testID}
      // The line runs under the screen's edge padding, and starts level with everything else.
      style={{ marginHorizontal: -space.m }}
      contentContainerStyle={{ paddingHorizontal: space.m, gap: space.s }}
    >
      {children}
    </ScrollView>
  );
}
