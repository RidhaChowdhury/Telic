import { Pressable } from 'react-native';

import { effortNumber, effortQuestion, EFFORTS, type EffortScale } from '@/domain/lifting';
import { Column, Row, Text } from '@/ui/kit';
import { radius, size, usePalette } from '@/ui/theme';

/** How hard a set was, as RPE or RIR. The answer is always reps left. `prefix` keeps the test ids of several apart. */
export function EffortPicker({
  lift,
  scale,
  value,
  onPick,
  prefix = 'effort',
}: {
  /** Names the lift, when more than one is asked about. */
  lift?: string;
  scale: EffortScale;
  value: number | null;
  onPick: (rir: number) => void;
  prefix?: string;
}) {
  const p = usePalette();
  return (
    <Column gap="xs">
      <Text variant="meta">{lift ? `${lift}: ${scale.toUpperCase()}` : effortQuestion(scale)}</Text>
      <Row gap="xs">
        {(scale === 'rpe' ? [...EFFORTS].reverse() : EFFORTS).map((n) => {
          const on = value === n;
          return (
            <Pressable
              key={n}
              onPress={() => onPick(n)}
              testID={`${prefix}-${n}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              // What the number means, on either scale.
              accessibilityLabel={`${lift ? `${lift}: ` : ''}${n === 4 ? '4 or more reps left' : `${n} ${n === 1 ? 'rep' : 'reps'} left`}`}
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
                {effortNumber(n, scale)}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Column>
  );
}
