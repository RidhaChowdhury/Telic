import { router } from 'expo-router';
import { useEffect } from 'react';

import { currentSet, formatGoal, formatPlates, formatRest, setLabel, shiftRest, stopRest, undoDone } from '@/domain/lifting';
import { useLog } from '@/state/LogContext';
import { useLifting } from '@/state/useLifting';
import { Button, Card, Column, Label, Row, Text } from '@/ui/kit';
import { loggedLine } from '@/ui/lift/workout/lines';
import { LoggedLine } from '@/ui/lift/workout/LoggedLine';
import { REST_STEP, RestButton, RestProgress } from '@/ui/lift/workout/RestControls';
import { useRest } from '@/ui/lift/workout/useRest';
import { Screen } from '@/ui/components';

/** In place of the timer, not on top of it: Back then goes to the lift, and a rest that ends meanwhile closes nothing. */
const openSettings = () => router.replace('/settings/lifting?at=rest');
const close = () => (router.canGoBack() ? router.back() : router.replace('/lift/workout'));

/** The rest timer, full screen. The time comes from the clock, so it is right after locking or switching apps. */
export default function RestScreen() {
  const lifting = useLifting();
  const ready = useLog((s) => s.ready);
  const { session, unit, settings, update } = lifting;
  const clock = useRest(lifting);
  const over = ready && clock === null;
  // Closes itself when the rest ends or is skipped, here or from the bar.
  useEffect(() => {
    if (over) close();
  }, [over]);
  if (!session?.rest || !clock) return null;

  const done = { exercise: session.rest.afterExercise, set: session.rest.afterSet };
  const after = session.exercises[done.exercise];
  const logged = after?.sets[done.set] ? loggedLine(session, done, unit, false) : null;
  const at = currentSet(session);
  const next = at ? session.exercises[at.exercise] : undefined;
  const nextSet = at && next ? next.sets[at.set] : undefined;
  const plates = next && nextSet ? formatPlates(next, nextSet.weightKg, settings, unit) : null;

  return (
    <Screen>
      <Column alignItems="center" gap="s">
        <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit aria-label={`${formatRest(clock.left)} left`}>
          {formatRest(clock.left)}
        </Text>
        <Text variant="meta" textAlign="center">
          of {formatRest(clock.total)}
          {after ? ` after ${after.name}` : ''}
        </Text>
      </Column>
      <RestProgress clock={clock} />
      <Row gap="s" flexWrap="wrap">
        <RestButton
          wide
          title="−15"
          label="Take 15 seconds off the rest"
          testID="rest-full-minus"
          onPress={() => update((s) => shiftRest(s, -REST_STEP, Date.now()))}
        />
        <RestButton
          wide
          title="+15"
          label="Add 15 seconds to the rest"
          testID="rest-full-plus"
          onPress={() => update((s) => shiftRest(s, REST_STEP, Date.now()))}
        />
      </Row>
      <Button title="Skip rest" onPress={() => update(stopRest)} testID="rest-full-skip" />
      {logged ? (
        <LoggedLine
          text={logged.text}
          action="Undo"
          label={logged.undo}
          onPress={() => update((s) => undoDone(s, done))}
          testID="rest-full-undo"
        />
      ) : null}
      {next && nextSet ? (
        <Card gap="xs">
          <Label>Next</Label>
          <Text variant="strong" tone="muted">
            {setLabel(next, at!.set)} · {formatGoal(nextSet, unit) || 'no target yet'}
          </Text>
          <Text tone="muted">{next.name}</Text>
          {plates ? <Text tone="muted">{plates}</Text> : null}
        </Card>
      ) : null}
      <Button title="Back to workout" kind="secondary" onPress={close} testID="rest-full-back" />
      <Button title="Rest times and sound" kind="quiet" onPress={openSettings} testID="rest-settings" />
    </Screen>
  );
}
