import { Pressable } from 'react-native';

import { Text } from '@/ui/kit';
import { motion, size, space } from '@/ui/tokens';

/** A word in the bar at the top of a page: Cancel. */
export function HeaderButton({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: size.tap,
        minWidth: size.tap,
        paddingHorizontal: space.s,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? motion.pressOpacity : 1,
      })}
    >
      <Text variant="strong">{label}</Text>
    </Pressable>
  );
}
