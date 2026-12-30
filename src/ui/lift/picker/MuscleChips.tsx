import { ScrollView } from 'react-native';

import { MUSCLE_GROUPS, type MuscleGroup } from '@/data/exercises/search';
import { space } from '@/ui/tokens';

import { ChipButton } from './ChoiceChips';

export type Chip = MuscleGroup | 'all';

const CHIPS: readonly { id: Chip; label: string }[] = [{ id: 'all', label: 'All' }, ...MUSCLE_GROUPS];

/** All, Chest, Back, Shoulders, Legs, Arms, Core. One is always on. */
export function MuscleChips({ value, onChange }: { value: Chip; onChange: (c: Chip) => void }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: space.s }}
    >
      {CHIPS.map((c) => (
        <ChipButton
          key={c.id}
          testID={`picker-chip-${c.id}`}
          label={c.label}
          on={c.id === value}
          onPress={() => onChange(c.id)}
        />
      ))}
    </ScrollView>
  );
}
