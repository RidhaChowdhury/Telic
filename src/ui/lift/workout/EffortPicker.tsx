import { Pressable } from 'react-native';

import { Column, Row, Text } from '@/ui/kit';
import { radius, size, usePalette } from '@/ui/theme';

const EFFORTS = [0, 1, 2, 3, 4] as const;
const effortWord = (rir: number) => (rir >= 4 ? '4+' : String(rir));

/** "2 to spare", "4+ to spare". Null when effort was not logged. */
export const effortText = (rir: number | null | undefined): string | null =>
  rir === null || rir === undefined ? null : `${effortWord(rir)} to spare`;

/** "How many more could you have done?" with 0, 1, 2, 3, 4+. `prefix` keeps the test ids of several apart. */
export function EffortPicker({
  title,
  value,
  onPick,
  prefix = 'effort',
}: {
  title?: string;
  value: number | null;
  onPick: (rir: number) => void;
  prefix?: string;
}) {
  const p = usePalette();
  return (
    <Column gap="xs">
      <Text variant="meta">{title ?? 'How many more could you have done?'}</Text>
      <Row gap="xs">
        {EFFORTS.map((n) => {
          const on = value === n;
          return (
            <Pressable
              key={n}
              onPress={() => onPick(n)}
              testID={`${prefix}-${n}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${title ? `${title}: ` : ''}${n === 4 ? '4 or more reps left' : `${n} ${n === 1 ? 'rep' : 'reps'} left`}`}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: size.tap,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.m,
                borderWidth: 1,
                borderColor: on ? p.ink : p.hairline,
                backgroundColor: on ? p.ink : p.lift,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text variant="strong" tone={on ? 'onInk' : 'ink'}>
                {effortWord(n)}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Column>
  );
}
