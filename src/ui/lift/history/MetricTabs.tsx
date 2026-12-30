import { Pressable, View } from 'react-native';

import { Text } from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size } from '@/ui/tokens';

import { METRIC_LABEL, type Metric } from './chartMath';

const ORDER: readonly Metric[] = ['e1rm', 'heaviest', 'volume'];

/** Looks like the kit's Segmented control, with a test id on each segment. */
export function MetricTabs({ value, onChange }: { value: Metric; onChange: (m: Metric) => void }) {
  const p = usePalette();
  return (
    <View
      style={{ flexDirection: 'row', backgroundColor: p.tone, borderWidth: 1, borderColor: p.hairline, borderRadius: radius.m }}
    >
      {ORDER.map((m) => {
        const on = m === value;
        return (
          <Pressable
            key={m}
            testID={`history-${m}`}
            onPress={() => onChange(m)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={METRIC_LABEL[m]}
            style={{
              flex: 1,
              minHeight: size.tap,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.m - 1,
              backgroundColor: on ? p.ink : 'transparent',
            }}
          >
            <Text variant="label" tone={on ? 'onInk' : 'muted'}>
              {METRIC_LABEL[m]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
