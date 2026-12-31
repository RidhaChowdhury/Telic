import { Pressable } from 'react-native';

import { Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

/** A word on the right of the page's bar. */
export function HeaderButton({
  title,
  label,
  onPress,
  testID,
}: {
  title: string;
  label?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={{ minHeight: size.tap, minWidth: size.tap, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text variant="strong">{title}</Text>
    </Pressable>
  );
}
