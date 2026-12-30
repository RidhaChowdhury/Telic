import { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { Exercise } from '@/domain/lifting';
import { Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { usePalette } from '@/ui/theme';
import { radius, size, space } from '@/ui/tokens';

export const PICTURE_SIZE = size.tap;

interface Props {
  readonly exercise: Exercise;
  /** Main muscles, and "last 70 × 10" for a recent lift. */
  readonly detail: string;
  /** 1, 2, 3 in the order tapped. Null = not selected. */
  readonly order: number | null;
  readonly onPress: (id: string) => void;
}

/** One lift: picture, name, muscles. A selected lift shows the place it will be added in. */
export const PickerRow = memo(function PickerRow({ exercise, detail, order, onPress }: Props) {
  const p = usePalette();
  return (
    <Pressable
      testID={`picker-row-${exercise.id}`}
      onPress={() => onPress(exercise.id)}
      accessibilityRole="button"
      accessibilityState={{ selected: order !== null }}
      accessibilityLabel={`${exercise.name}. ${detail}${order !== null ? `. Selected, number ${order}` : ''}`}
      style={({ pressed }) => ({
        minHeight: PICTURE_SIZE + space.s * 2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        paddingVertical: space.s,
        // The tone block of a selected row reaches into the side padding, so nothing shifts.
        marginHorizontal: -space.s,
        paddingHorizontal: space.s,
        borderRadius: order !== null ? radius.m : 0,
        backgroundColor: order !== null ? p.tone : 'transparent',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {/* Inset by the side padding, so the rule lines up with the search field and section rules. */}
      {order === null ? (
        <View
          style={{ position: 'absolute', left: space.s, right: space.s, bottom: 0, height: 1, backgroundColor: p.hairline }}
        />
      ) : null}
      <ExercisePicture exerciseId={exercise.id} size={PICTURE_SIZE} />
      <View style={{ flex: 1, gap: space.hair }}>
        <Text variant="strong" textAlign="left">
          {exercise.name}
        </Text>
        <Text variant="small" tone="muted" textAlign="left">
          {detail}
        </Text>
      </View>
      {order !== null ? (
        <View
          style={{
            width: size.pill,
            height: size.pill,
            borderRadius: radius.pill,
            backgroundColor: p.ink,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="label" tone="onInk">
            {order}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
});
