import { router } from 'expo-router';
import { useState } from 'react';

import { useHealth } from '@/state/HealthContext';
import { useToday } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { Card, Column, Hairline, Label, ListRow, PageTitle, RecoveryIcon, StateLine, Text } from '@/ui/kit';

/**
 * The Coach tab, until the coach can answer (S6-04): the call of the day with the reasons behind it, and the way to
 * the recovery check. All of it is worked out on the phone, so it is the same offline.
 */
export default function CoachTab() {
  const { directive, status, refresh } = useHealth();
  const [now] = useState(() => new Date());
  const view = useToday(null, now);
  const reading = status === 'loading' || status === 'idle';
  // The call is about the newest day Apple Health has. It is only shown as today's when that day has a score.
  const call = view.result?.score != null ? directive : null;

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading' && !!call}>
      <PageTitle title="Coach" />
      {call ? (
        <Column gap="l">
          <Card testID="coach-call">
            <Label>{"Today's call"}</Label>
            <Text variant="call">{call.call}</Text>
            <Text>{call.training}</Text>
          </Card>
          {call.lines.length ? (
            <Column gap="s" testID="coach-reasons">
              <Label>Why</Label>
              <Column>
                {call.lines.map((line) => (
                  <Column key={line.id}>
                    <Hairline />
                    <Text paddingVertical="row">{line.text}</Text>
                  </Column>
                ))}
                <Hairline />
              </Column>
            </Column>
          ) : null}
        </Column>
      ) : status === 'error' ? (
        <StateLine text="Couldn’t read Apple Health." action="Try again" onAction={() => void refresh()} testID="coach-error" />
      ) : status === 'unavailable' ? (
        <StateLine
          text="Apple Health gave no data, so there is no call. Logging still works."
          action="Try again"
          onAction={() => void refresh()}
          testID="coach-no-health"
        />
      ) : reading ? (
        <StateLine text="Reading Apple Health" testID="coach-reading" />
      ) : (
        <StateLine
          text="No call yet today. It needs last night’s sleep and heart data from Apple Health."
          testID="coach-empty"
        />
      )}
      <ListRow
        icon={RecoveryIcon}
        label="Recovery"
        detail="Your score, what moved it, and how you feel"
        chevron
        last
        onPress={() => router.push('/recovery')}
        testID="coach-recovery"
      />
    </Screen>
  );
}
