import { Card, ChallengeIcon, CrewIcon, Hairline, Icon, PageTitle, Row, Text } from '@/ui/kit';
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
        <Icon icon={CrewIcon} />
        <Text variant="title">Compete with your friends</Text>
        <Text tone="muted">
          A new challenge every Monday: protein days, sleep by 11, steps or sessions. You choose what each friend can see, one
          metric at a time.
        </Text>
      </Card>
      <Hairline />
      <Row gap="s" alignItems="flex-start">
        <Icon icon={ChallengeIcon} color="muted" small />
        <Text variant="small" tone="muted" flex={1}>
          Crews arrive in a later update. Sign in with Apple under You so friends can find you.
        </Text>
      </Row>
    </Screen>
  );
}
