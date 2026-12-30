import { useWindowDimensions } from 'react-native';

import { exerciseImages } from '@/data/exercises/images';
import { PICTURE_CREDIT } from '@/data/exercises/library';
import { Button, Column, Row, Sheet, Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { size, space } from '@/ui/theme';

/** The lift's start and end drawings side by side, and its steps. */
export function HowToSheet({
  name,
  exerciseId,
  steps,
  onClose,
  onHistory,
}: {
  name: string;
  exerciseId: string | undefined;
  steps: readonly string[];
  onClose: () => void;
  onHistory: () => void;
}) {
  const { width } = useWindowDimensions();
  const poses = Math.min(2, exerciseImages(exerciseId).length);
  const side = Math.min(size.tap * 4, (width - space.m * 2 - space.gap) / 2);
  return (
    <Sheet
      title={name}
      onClose={onClose}
      testID="sheet-how"
      footer={<Button title="Last times" kind="secondary" onPress={onHistory} testID="how-history" />}
    >
      {poses > 0 ? (
        <Row gap="gap" justifyContent="center" paddingBottom="s">
          {Array.from({ length: poses }, (_, i) => (
            <ExercisePicture key={i} exerciseId={exerciseId} pose={i} size={side} />
          ))}
        </Row>
      ) : null}
      {steps.length === 0 ? <Text tone="muted">This is a lift you made, so there are no drawings or steps for it.</Text> : null}
      {steps.map((s, i) => (
        <Row
          key={s}
          minHeight={size.tap}
          alignItems="center"
          gap="m"
          paddingVertical="s"
          borderTopWidth={1}
          borderTopColor="hairline"
        >
          <Text variant="strong">{i + 1}</Text>
          <Text flex={1}>{s}</Text>
        </Row>
      ))}
      {poses > 0 ? (
        <Column paddingTop="s">
          <Text variant="caption" tone="muted">
            {PICTURE_CREDIT.text}
          </Text>
        </Column>
      ) : null}
    </Sheet>
  );
}
