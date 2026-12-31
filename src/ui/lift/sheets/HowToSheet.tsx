import { useWindowDimensions } from 'react-native';

import { exerciseImages } from '@/state/exerciseImages';
import { PICTURE_CREDIT } from '@/state/exercises';
import { Button, Column, Row, Sheet, Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { size, space } from '@/ui/theme';

/** The lift's start and finish side by side, and its steps in order. */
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
  const says = poses === 0 ? `No picture of ${name}` : poses === 1 ? name : `${name}, start and finish`;
  return (
    <Sheet
      title={name}
      onClose={onClose}
      testID="sheet-how"
      footer={<Button title="Last times" kind="secondary" onPress={onHistory} testID="how-history" />}
    >
      {/* Tamagui takes the web's words for this and gives iOS its own. */}
      <Row testID="how-picture" accessible role="img" aria-label={says} gap="gap" justifyContent="center" paddingBottom="m">
        {poses === 0 ? (
          <ExercisePicture exerciseId={undefined} size={size.tap * 2} />
        ) : (
          Array.from({ length: poses }, (_, i) => <ExercisePicture key={i} exerciseId={exerciseId} pose={i} size={side} />)
        )}
      </Row>
      {steps.length === 0 ? (
        <Text tone="muted" textAlign="center">
          There are no pictures or steps for this lift.
        </Text>
      ) : null}
      {steps.map((s, i) => (
        <Row
          key={i}
          // Read as one: the number, then the step.
          accessible
          aria-label={`${i + 1}. ${s}`}
          minHeight={size.tap}
          alignItems="flex-start"
          gap="row"
          paddingVertical="row"
          borderTopWidth={1}
          borderTopColor="hairline"
        >
          <Text variant="strong" minWidth={size.iconSmall}>
            {`${i + 1}.`}
          </Text>
          <Text flex={1}>{s}</Text>
        </Row>
      ))}
      {poses > 0 || steps.length > 0 ? (
        <Column paddingTop="s">
          <Text variant="caption" tone="muted">
            {PICTURE_CREDIT.text}
          </Text>
        </Column>
      ) : null}
    </Sheet>
  );
}
