import { Card, ChallengeIcon, Column, CrewIcon, Icon, PageTitle, Row, Text } from '@/ui/kit';
import { Screen } from '@/ui/components';

/**
 * Crew: small-group competition with friends (spec CR-1 to CR-3). It ships in
 * build slice 6; until then the tab says plainly what's coming.
 */
export default function CrewScreen() {
  return (
    <Screen>
      <PageTitle title="Crew" />
      <Card testID="crew-empty">
        <Row gap="s" alignItems="center">
          <Icon icon={CrewIcon} />
          <Text variant="strong">Compete with your friends</Text>
        </Row>
        <Text tone="muted">
          A new challenge every Monday: protein days, sleep by 11, steps or sessions. You choose what each friend can see, one
          metric at a time.
        </Text>
      </Card>
      <Column gap="s">
        <Row gap="s" alignItems="center">
          <Icon icon={ChallengeIcon} color="muted" small />
          <Text variant="small" tone="muted">
            Crews arrive in a later update. Sign in with Apple under You so friends can find you.
          </Text>
        </Row>
      </Column>
    </Screen>
  );
}
