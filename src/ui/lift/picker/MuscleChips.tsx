import { Pressable, ScrollView, Text as RNText } from 'react-native';

import { MUSCLE_GROUPS, type MuscleGroup } from '@/data/exercises/search';
import { usePalette } from '@/ui/theme';
import { radius, size, space, type } from '@/ui/tokens';

export type Chip = MuscleGroup | 'all';

const CHIPS: readonly { id: Chip; label: string }[] = [{ id: 'all', label: 'All' }, ...MUSCLE_GROUPS];

/** All, Chest, Back, Shoulders, Legs, Arms, Core. One is always on. */
export function MuscleChips({ value, onChange }: { value: Chip; onChange: (c: Chip) => void }) {
  const p = usePalette();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.s }}>
      {CHIPS.map((c) => {
        const on = c.id === value;
        return (
          <Pressable
            key={c.id}
            testID={`picker-chip-${c.id}`}
            onPress={() => onChange(c.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={c.label}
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
            <RNText style={[type.bodyStrong, { color: on ? p.page : p.muted }]}>{c.label}</RNText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
