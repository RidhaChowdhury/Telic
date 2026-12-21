import { ChallengeIcon, Icon, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

/** The trophy and the word: a record never shows as an icon alone. */
export function PrBadge() {
  return (
    <Row
      testID="pr-badge"
      aria-label="Personal record"
      alignItems="center"
      gap="xs"
      backgroundColor="lift"
      borderWidth={1}
      borderColor="hairline"
      borderRadius="pill"
      minHeight={size.pill}
      paddingHorizontal="s"
    >
      <Icon icon={ChallengeIcon} small />
      <Text variant="label">PR</Text>
    </Row>
  );
}
