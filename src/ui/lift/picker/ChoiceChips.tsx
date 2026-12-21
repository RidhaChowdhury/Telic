import { Pressable, Text as RNText, View } from 'react-native';

import { usePalette } from '@/ui/theme';
import { radius, size, space, type } from '@/ui/tokens';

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
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            testID={`${testIDPrefix}-${o.id}`}
            onPress={() => onChange(o.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              minHeight: size.tap,
              minWidth: size.tap,
              paddingHorizontal: space.m,
              borderRadius: radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? p.ink : p.track,
            }}
          >
            <RNText style={[type.bodyStrong, { color: on ? p.page : p.muted }]}>{o.label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}
