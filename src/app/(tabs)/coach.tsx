import { router } from 'expo-router';
import { useState } from 'react';

import { nightsIn } from '@/domain/baseline';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { useToday } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { Card, coachCall, Column, Hairline, Label, ListRow, PageTitle, RecoveryIcon, StateLine, Text } from '@/ui/kit';
import { HurtingNow } from '@/ui/lift/start/HurtingNow';

/**
 * The Coach tab, until the coach can answer (S6-04): the call of the day with the reasons behind it, and the way to
 * the recovery check. All of it is worked out on the phone, so it is the same offline.
 */
export default function CoachTab() {
  const { days, directive, status, refresh } = useHealth();
  const onSkipped = useLog((s) => s.log.prefs.onSkippedWorkout);
  const [now] = useState(() => new Date());
  const view = useToday(null, now);
  const reading = status === 'loading' || status === 'idle';
  const call = coachCall({
    plan: view.plan,
    result: view.result,
    directive,
    nights: nightsIn(days, view.today),
    onSkipped,
  });

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading' && call.kind === 'call'}>
      <PageTitle title="Coach" />
      <HurtingNow />
      {call.kind === 'call' ? (
        <Column gap="l">
          <Card testID="coach-call">
            <Label>{"Today's call"}</Label>
            {call.sentence ? <Text variant="call">{call.sentence}</Text> : null}
            <Column>
              {/* The call reads the body, the plan is what was set. On a low day they are two things, as on Today. */}
              <Text variant="meta">On your plan</Text>
              <Text variant={call.sentence ? 'strong' : 'call'}>{call.session}</Text>
              <Text>{call.detail}</Text>
            </Column>
            {call.note ? <Text testID="coach-note">{call.note}</Text> : null}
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
      ) : call.kind === 'learning' ? (
        <StateLine
          text={`No call yet. It takes ${call.needed} nights of sleep and heart data to set your baseline. ${call.nights} of ${call.needed} nights in.`}
          testID="coach-learning"
        />
      ) : (
        <StateLine text="No call yet today. It needs last night’s sleep and heart data from Apple Health." testID="coach-empty" />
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
