import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScrollView, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentSet, finishSet, pastFor, workSets } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { useTimerNotice } from '@/state/useTimerNotice';
import type { Lifting } from '@/state/useLifting';
import { useLifting } from '@/state/useLifting';
import { AddIcon, Button, Card, Column, Row, Text } from '@/ui/kit';
import { ExerciseBlock } from '@/ui/lift/workout/ExerciseBlock';
import { WorkoutHeader } from '@/ui/lift/workout/Header';
import { setsLeft, workProgress } from '@/ui/lift/workout/lines';
import { RestBar } from '@/ui/lift/workout/RestBar';
import { useKeepScreenOn } from '@/ui/lift/workout/useKeepScreenOn';
import { useTodayBand } from '@/ui/lift/workout/useTodayBand';
import { space } from '@/ui/theme';

type Panel = 'more' | 'discard' | 'finish' | 'nothing' | null;

export default function LiftWorkout() {
  const lifting = useLifting();
  const { ready, state } = useLog();
  const [leaving, setLeaving] = useState(false);
  // While the open workout loads from storage there is no session yet. Don't send the user away.
  if (!ready || leaving) return null;
  if (!lifting.session) return <Redirect href="/lift" />;
  return <Workout lifting={lifting} session={lifting.session} sessions={state.sessions} onLeaving={() => setLeaving(true)} />;
}

function Workout({
  lifting,
  session,
  sessions,
  onLeaving,
}: {
  lifting: Lifting;
  session: WorkoutSession;
  sessions: readonly WorkoutSession[];
  onLeaving: () => void;
}) {
  useKeepScreenOn();
  const insets = useSafeAreaInsets();
  const notice = useTimerNotice();
  const band = useTodayBand();
  const [panel, setPanel] = useState<Panel>(null);
  const [needReps, setNeedReps] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const blockY = useRef<Record<number, number>>({});
  const cardY = useRef(0);
  const latest = useRef({ lifting, current: currentSet(session) });
  const asked = useRef(false);

  const current = currentSet(session);
  useEffect(() => {
    latest.current = { lifting, current };
  });

  // The last time each lift was done, found again only when the lifts or the history change.
  const lifts = session.exercises.map((e) => e.exerciseId ?? e.name).join('|');
  const past = useMemo(
    () => session.exercises.map((e) => workSets(pastFor(sessions, e, { excludeId: session.id })[0]?.exercise.sets ?? [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, session.id, lifts],
  );

  // A workout that was just started empty opens the picker, once.
  const empty = session.exercises.length === 0;
  useEffect(() => {
    if (asked.current || !empty) return;
    asked.current = true;
    if (Date.now() - Date.parse(session.startedAt) < 15000) router.push('/lift/picker?for=workout');
  }, [empty, session.startedAt]);

  // Keep the current set in view after Done. An edit from an exercise's open menu stays put instead:
  // changing the warm-ups there can move the current set, and the menu being used must not slide away.
  const openMenus = useRef(0);
  const afterDone = useRef(false);
  const onMenu = useCallback((open: boolean) => {
    openMenus.current += open ? 1 : -1;
  }, []);
  const at = current ? `${current.exercise}-${current.set}` : 'none';
  const currentExercise = current?.exercise ?? null;
  useEffect(() => {
    if (openMenus.current > 0 && !afterDone.current) return;
    afterDone.current = false;
    const id = setTimeout(() => {
      if (currentExercise === null) {
        scroll.current?.scrollToEnd({ animated: true });
        return;
      }
      const y = (blockY.current[currentExercise] ?? 0) + cardY.current;
      scroll.current?.scrollTo({ y: Math.max(0, y - space.xl * 2), animated: true });
    }, 120);
    return () => clearTimeout(id);
  }, [at, currentExercise]);

  const finishCurrent = () => {
    const { lifting: l, current: c } = latest.current;
    const set = c ? l.session?.exercises[c.exercise]?.sets[c.set] : undefined;
    if (!c || !set) return;
    if (set.reps === null) {
      setNeedReps(true);
      return;
    }
    setNeedReps(false);
    afterDone.current = true;
    const now = Date.now();
    l.update((s) => finishSet(s, c, l.settings, now));
  };
  // A typed number is saved when the field loses focus, so close the keyboard and finish once it is down.
  const onDone = () => {
    if (!Keyboard.isVisible?.()) {
      finishCurrent();
      return;
    }
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      sub.remove();
      finishCurrent();
    });
    Keyboard.dismiss();
  };

  const { done, total } = workProgress(session);
  const left = total - done;
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/lift'));
  const finishNow = () => {
    onLeaving();
    const id = lifting.finish();
    if (id) router.replace(`/lift/summary/${id}`);
  };
  const requestFinish = () => {
    if (done === 0) setPanel('nothing');
    else if (left > 0) setPanel('finish');
    else finishNow();
  };
  const discard = () => {
    onLeaving();
    lifting.discard();
    router.replace('/lift');
  };
  const addExercise = () => router.push('/lift/picker?for=workout');

  return (
    <Column flex={1} backgroundColor="page">
      <WorkoutHeader session={session} band={band} onLeave={leave} onMore={() => setPanel((p) => (p === 'more' || p === 'discard' ? null : 'more'))} onFinish={requestFinish} />
      {notice ? (
        <Text variant="small" tone="muted" paddingHorizontal="m" paddingVertical="s">
          {notice}
        </Text>
      ) : null}
      {panel ? (
        <Card margin="m" marginBottom={0}>
          {panel === 'more' ? (
            <Button title="Discard workout" kind="quiet" onPress={() => setPanel('discard')} testID="workout-discard" />
          ) : null}
          {panel === 'discard' ? (
            <>
              <Text>Delete this workout and everything in it? This cannot be undone.</Text>
              <Row gap="s">
                <Column flex={1}>
                  <Button compact title="Delete workout" onPress={discard} testID="workout-discard-confirm" />
                </Column>
                <Column flex={1}>
                  <Button title="Keep it" kind="quiet" onPress={() => setPanel(null)} />
                </Column>
              </Row>
            </>
          ) : null}
          {panel === 'finish' ? (
            <>
              <Text>{setsLeft(left)}. Finish anyway?</Text>
              <Row gap="s">
                <Column flex={1}>
                  <Button compact title="Finish" onPress={finishNow} testID="workout-finish-anyway" />
                </Column>
                <Column flex={1}>
                  <Button title="Keep going" kind="quiet" onPress={() => setPanel(null)} testID="workout-keep-going" />
                </Column>
              </Row>
            </>
          ) : null}
          {panel === 'nothing' ? (
            <>
              <Text>Nothing is logged yet. Discard this workout instead?</Text>
              <Row gap="s">
                <Column flex={1}>
                  <Button compact title="Discard" onPress={discard} testID="workout-discard-confirm" />
                </Column>
                <Column flex={1}>
                  <Button title="Keep going" kind="quiet" onPress={() => setPanel(null)} testID="workout-keep-going" />
                </Column>
              </Row>
            </>
          ) : null}
        </Card>
      ) : null}
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          padding: space.m,
          gap: space.l,
          paddingBottom: insets.bottom + space.xl * 2 + (session.rest ? barHeight : 0),
        }}
      >
        {session.exercises.map((e, i) => (
          <ExerciseBlock
            key={e.plan?.key ?? `${e.name}-${i}`}
            index={i}
            band={band}
            count={session.exercises.length}
            session={session}
            past={past[i]!}
            current={current}
            lifting={lifting}
            needReps={needReps && current?.exercise === i && e.sets[current.set]?.reps === null}
            nextLinked={
              e.plan?.superset == null ? (session.exercises[i + 1]?.plan?.superset ?? null) !== null : session.exercises[i + 1]?.plan?.superset === e.plan.superset
            }
            joinedAbove={e.plan?.superset != null && session.exercises[i - 1]?.plan?.superset === e.plan.superset}
            onDone={onDone}
            onMenu={onMenu}
            onLayoutY={(y) => {
              blockY.current[i] = y;
            }}
            onCardY={(y) => {
              cardY.current = y;
            }}
          />
        ))}
        {empty ? (
          <Card>
            <Text variant="title">Add your first exercise</Text>
            <Text tone="muted">Pick a lift and its sets show up here.</Text>
          </Card>
        ) : null}
        {!empty && current === null ? (
          <Button title="Finish workout" onPress={requestFinish} testID="workout-finish-bottom" />
        ) : null}
        <Button title="Add exercise" kind="secondary" icon={AddIcon} onPress={addExercise} testID="workout-add-exercise" />
      </ScrollView>
      <RestBar lifting={lifting} onHeight={setBarHeight} />
    </Column>
  );
}
