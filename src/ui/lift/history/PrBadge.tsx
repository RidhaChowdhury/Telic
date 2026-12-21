import { ChallengeIcon, Icon, Row, Text } from '@/ui/kit';

/** The trophy and the word: a record never shows as an icon alone. */
export function PrBadge() {
  return (
    <Row
      testID="pr-badge"
      aria-label="Personal record"
      alignItems="center"
      gap="xs"
      backgroundColor="track"
      borderRadius="pill"
      paddingHorizontal="s"
      paddingVertical="xs"
    >
      <Icon icon={ChallengeIcon} small />
      <Text variant="strong">PR</Text>
    </Row>
  );
}
