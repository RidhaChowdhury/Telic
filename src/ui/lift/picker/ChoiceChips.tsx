import { Pressable } from 'react-native';

import { Row, Text } from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size, space } from '@/ui/tokens';

/** One chip: an ink fill when selected, a hairline outline when not. */
export function ChipButton({ testID, label, on, onPress }: { testID: string; label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: size.tap,
        minWidth: size.tap,
        paddingHorizontal: space.m,
        borderRadius: radius.m,
        borderWidth: 1,
        borderColor: on ? p.ink : p.hairline,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? p.ink : 'transparent',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="strong" tone={on ? 'onInk' : 'ink'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Pick one of a few. Wraps onto more lines instead of scrolling. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  testIDPrefix: string;
}) {
  return (
    <Row flexWrap="wrap" gap="s">
      {options.map((o) => (
        <ChipButton
          key={o.id}
          testID={`${testIDPrefix}-${o.id}`}
          label={o.label}
          on={o.id === value}
          onPress={() => onChange(o.id)}
        />
      ))}
    </Row>
  );
}
