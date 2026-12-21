import { Button, Card, Column, Row, Text } from '@/ui/kit';

/** Sessions whose question was answered in this run, so opening the summary again does not ask twice. */
export const answeredChanges = new Set<string>();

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
      <Text>{question}</Text>
      <Row gap="s">
        <Column flex={1}>
          <Button title="Just today" kind="secondary" onPress={onJustToday} testID="summary-just-today" />
        </Column>
        <Column flex={1}>
          <Button title={many ? 'Keep them' : 'Keep it'} onPress={onKeep} testID="summary-keep" />
        </Column>
      </Row>
    </Card>
  );
}
