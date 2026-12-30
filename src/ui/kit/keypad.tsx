import { Pressable } from 'react-native';
import { XStack, YStack } from 'tamagui';

import { usePalette } from '../theme';
import { radius, size, space } from '../tokens';
import { BackspaceIcon } from './icons';
import { Button, Icon, Text } from './index';

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'delete'],
] as const;

export type KeypadKey = (typeof ROWS)[number][number];

const SPOKEN: Partial<Record<KeypadKey, string>> = { '.': 'Decimal point', delete: 'Delete' };
const ID: Partial<Record<KeypadKey, string>> = { '.': 'decimal' };

/**
 * Number keys drawn inside a sheet. The iPhone's own keypad would cover the sheet's button,
 * and has no Done.
 */
export function Keypad({
  onKey,
  onDone,
  doneDisabled,
}: {
  onKey: (key: KeypadKey) => void;
  onDone: () => void;
  doneDisabled?: boolean;
}) {
  const p = usePalette();
  return (
    <YStack gap="s">
      {ROWS.map((row) => (
        <XStack key={row[0]} gap="s">
          {row.map((key) => (
            <Pressable
              key={key}
              onPress={() => onKey(key)}
              testID={`key-${ID[key] ?? key}`}
              accessibilityRole="button"
              accessibilityLabel={SPOKEN[key] ?? key}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: size.control,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.m,
                backgroundColor: p.well,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              {key === 'delete' ? <Icon icon={BackspaceIcon} /> : <Text variant="value">{key}</Text>}
            </Pressable>
          ))}
        </XStack>
      ))}
      <YStack marginTop={space.s}>
        <Button title="Done" onPress={onDone} disabled={doneDisabled} testID="key-done" />
      </YStack>
    </YStack>
  );
}
