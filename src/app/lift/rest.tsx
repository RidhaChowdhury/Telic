import { router } from 'expo-router';
import { useEffect } from 'react';

import { currentSet, formatPlates, formatRest, formatSet, setLabel, shiftRest, stopRest } from '@/domain/lifting';
import { useLog } from '@/state/LogContext';
import { useLifting } from '@/state/useLifting';
import { Button, Column, Label, Row, Text } from '@/ui/kit';
import { REST_STEP, RestButton, RestProgress } from '@/ui/lift/workout/RestBar';
import { useRest } from '@/ui/lift/workout/useRest';
import { Screen } from '@/ui/components';
import { type } from '@/ui/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/lift/workout'));

/** The rest timer, full screen. The time comes from the clock, so it is right after locking or switching apps. */
export default function RestScreen() {
  const lifting = useLifting();
  const { ready } = useLog();
  const { session, unit, settings, update } = lifting;
  const clock = useRest(lifting);
  const over = ready && clock === null;
  // Closes itself when the rest ends or is skipped, here or from the bar.
  useEffect(() => {
    if (over) close();
  }, [over]);
  if (!session?.rest || !clock) return null;

  const after = session.exercises[session.rest.afterExercise];
  const at = currentSet(session);
  const next = at ? session.exercises[at.exercise] : undefined;
  const nextSet = at && next ? next.sets[at.set] : undefined;
  const plates = next && nextSet ? formatPlates(next, nextSet.weightKg, settings, unit) : null;

  return (
    <Screen>
      <Column alignItems="center" gap="s">
        <Text
          fontSize={type.hero.fontSize}
          lineHeight={`${type.hero.fontSize}px`}
          fontWeight="600"
          letterSpacing={type.hero.letterSpacing}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontVariant: ['tabular-nums'] }}
          aria-label={`${formatRest(clock.left)} left`}
        >
          {formatRest(clock.left)}
        </Text>
        <Text tone="muted" textAlign="center">
          of {formatRest(clock.total)}
          {after ? ` after ${after.name}` : ''}
        </Text>
      </Column>
      <RestProgress clock={clock} />
      <Row gap="s" flexWrap="wrap">
        <RestButton wide title="−15" label="Take 15 seconds off the rest" testID="rest-full-minus" onPress={() => update((s) => shiftRest(s, -REST_STEP, Date.now()))} />
        <RestButton wide title="+15" label="Add 15 seconds to the rest" testID="rest-full-plus" onPress={() => update((s) => shiftRest(s, REST_STEP, Date.now()))} />
      </Row>
      <Button title="Skip rest" onPress={() => update(stopRest)} testID="rest-full-skip" />
      {next && nextSet ? (
        <Column gap="xs">
          <Label>Next</Label>
          <Text variant="title">
            {setLabel(next, at!.set)} · {formatSet(nextSet, unit) || 'no target yet'}
          </Text>
          <Text tone="muted">{next.name}</Text>
          {plates ? <Text tone="muted">{plates}</Text> : null}
        </Column>
      ) : null}
      <Button title="Back to workout" kind="secondary" onPress={close} testID="rest-full-back" />
    </Screen>
  );
}
