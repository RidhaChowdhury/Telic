import { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { Exercise } from '@/domain/lifting';
import { AddIcon, Icon, SwapIcon, Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { usePalette } from '@/ui/theme';
import { motion, radius, size, space } from '@/ui/tokens';

export const PICTURE_SIZE = size.row;

interface Props {
  readonly exercise: Exercise;
  /** Main muscles, and "last 70 × 10" for a recent lift. */
  readonly detail: string;
  /** 1, 2, 3 in the order tapped. Null = not picked. */
  readonly order: number | null;
  /** A tap puts this lift in the place of another one, at once. */
  readonly swapping: boolean;
  readonly onPress: (id: string) => void;
}

/** One lift: picture, name, muscles, and a + that turns into the place it will be added in. The whole row taps. */
export const PickerRow = memo(function PickerRow({ exercise, detail, order, swapping, onPress }: Props) {
  const p = usePalette();
  const on = order !== null;
  return (
    <Pressable
      testID={`picker-row-${exercise.id}`}
      onPress={() => onPress(exercise.id)}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${exercise.name}. ${detail}${on ? `. Selected, number ${order}` : ''}`}
      accessibilityHint={swapping ? 'Swaps it in' : on ? 'Takes it out again' : 'Adds it'}
      style={({ pressed }) => ({
        minHeight: PICTURE_SIZE + space.s * 2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.row,
        paddingVertical: space.s,
        // The tone block of a picked row reaches into the side padding, so nothing shifts.
        marginHorizontal: -space.s,
        paddingHorizontal: space.s,
        borderRadius: on ? radius.m : 0,
        backgroundColor: on ? p.tone : 'transparent',
        opacity: pressed ? motion.pressOpacity : 1,
      })}
    >
      {/* Inset by the side padding, so the rule lines up with the search field and section rules. */}
      {on ? null : (
        <View
          style={{ position: 'absolute', left: space.s, right: space.s, bottom: 0, height: 1, backgroundColor: p.hairline }}
        />
      )}
      <ExercisePicture exerciseId={exercise.id} size={PICTURE_SIZE} />
      <View style={{ flex: 1, gap: space.hair }}>
        <Text variant="strong" textAlign="left">
          {exercise.name}
        </Text>
        <Text variant="small" tone="muted" textAlign="left">
          {detail}
        </Text>
      </View>
      {/* As wide on or off, so the name does not move under the finger. */}
      <View
        style={{
          minWidth: size.pill,
          minHeight: size.pill,
          borderRadius: radius.pill,
          backgroundColor: on ? p.ink : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? (
          <Text variant="label" tone="onInk">
            {order}
          </Text>
        ) : (
          <Icon icon={swapping ? SwapIcon : AddIcon} color="muted" small={swapping} />
        )}
      </View>
    </Pressable>
  );
});
