import { Pressable } from 'react-native';

import { Row, Text } from '@/ui/kit';
import { size, space } from '@/ui/theme';

/** What was logged, with a quiet way to take it back at the right: "Set 2 logged, 205 × 8" and Undo. */
export function LoggedLine({
  text,
  action,
  label,
  onPress,
  testID,
}: {
  text: string;
  action: string;
  /** Spoken in place of the action. */ label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Row alignItems="center" justifyContent="space-between" gap="s">
      <Text variant="strong" flexShrink={1}>
        {text}
      </Text>
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => ({
          minHeight: size.tap,
          minWidth: size.tap,
          paddingLeft: space.s,
          justifyContent: 'center',
          alignItems: 'flex-end',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text variant="small" tone="ink" textDecorationLine="underline">
          {action}
        </Text>
      </Pressable>
    </Row>
  );
}
