import { Pressable } from 'react-native';

import type { EffortScale } from '@/domain/lifting';

import { Column, Row, Text } from '../kit';
import { usePalette } from '../theme';
import { radius, size } from '../tokens';

const SCALES: readonly { id: EffortScale; name: string; means: string }[] = [
  { id: 'rpe', name: 'RPE', means: '10 is nothing left' },
  { id: 'rir', name: 'RIR', means: 'reps you had left' },
];

/** What effort is called in a workout. Only the words change: a set keeps the reps that were left. */
export function EffortScalePick({ value, onChange }: { value: EffortScale; onChange: (s: EffortScale) => void }) {
  const p = usePalette();
  return (
    <Column gap="s">
      <Text>Show effort as</Text>
      <Row role="radiogroup" aria-label="Show effort as" gap="xs">
        {SCALES.map(({ id, name, means }) => {
          const on = id === value;
          return (
            <Pressable
              key={id}
              onPress={() => onChange(id)}
              testID={`lifting-effort-${id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${name}, ${means}`}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: size.row,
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
                {name}
              </Text>
              <Text variant="caption" tone={on ? 'onInk' : 'muted'}>
                {means}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Column>
  );
}
