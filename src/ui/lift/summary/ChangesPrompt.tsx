import { Button, Card, Column, Row, Text } from '@/ui/kit';

/** "You added a set of lateral raises. Keep it in Upper?" */
export function ChangesPrompt({
  question,
  many,
  onJustToday,
  onKeep,
}: {
  question: string;
  many: boolean;
  onJustToday: () => void;
  onKeep: () => void;
}) {
  return (
    <Card testID="summary-changes">
      <Text variant="strong">{question}</Text>
      <Row gap="s">
        <Column flex={1}>
          <Button title="Just today" kind="quiet" onPress={onJustToday} testID="summary-just-today" />
        </Column>
        <Column flex={1}>
          <Button title={many ? 'Keep them' : 'Keep it'} compact onPress={onKeep} testID="summary-keep" />
        </Column>
      </Row>
    </Card>
  );
}
