import { memo } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

import type { Exercise } from '@/domain/lifting';
import { Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { usePalette } from '@/ui/theme';
import { size, space, type } from '@/ui/tokens';

export const PICTURE_SIZE = size.tap + space.xs;
const BADGE = size.icon + space.xs;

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
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <ExercisePicture exerciseId={exercise.id} size={PICTURE_SIZE} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="strong" textAlign="left">
          {exercise.name}
        </Text>
        <Text variant="small" tone="muted" textAlign="left">
          {detail}
        </Text>
      </View>
      {order !== null ? (
        <View style={{ width: BADGE, height: BADGE, borderRadius: BADGE, backgroundColor: p.ink, alignItems: 'center', justifyContent: 'center' }}>
          <RNText style={[type.small, { color: p.page, fontWeight: '700' }]}>{order}</RNText>
        </View>
      ) : null}
    </Pressable>
  );
});
