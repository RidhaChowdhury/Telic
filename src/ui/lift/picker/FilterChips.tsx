import { memo } from 'react';

import { KITS, MUSCLE_GROUPS } from '@/state/exercises';
import { Chip, ChipRow, Column } from '@/ui/kit';

import type { Filters } from './pickerList';

const flip = <T,>(list: readonly T[], id: T): readonly T[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** A line of muscles and a line of equipment. Any number of each can be on, and a lift has to fit both lines. */
export const FilterChips = memo(function FilterChips({ value, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  return (
    <Column gap="s">
      <ChipRow testID="picker-muscles">
        {MUSCLE_GROUPS.map((m) => (
          <Chip
            key={m.id}
            testID={`picker-muscle-${m.id}`}
            label={m.label}
            on={value.muscles.includes(m.id)}
            onPress={() => onChange({ ...value, muscles: flip(value.muscles, m.id) })}
          />
        ))}
      </ChipRow>
      <ChipRow testID="picker-kits">
        {KITS.map((k) => (
          <Chip
            key={k.id}
            testID={`picker-kit-${k.id}`}
            label={k.label}
            on={value.kits.includes(k.id)}
            onPress={() => onChange({ ...value, kits: flip(value.kits, k.id) })}
          />
        ))}
      </ChipRow>
    </Column>
  );
});
