import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, type View } from 'react-native';

import { liftingKcal, sameExercise, sessionPrs } from '@/domain/lifting';
import { keepable, routineThen } from '@/domain/lifting/day';
import {
  applyChanges,
  changesQuestion,
  isFresh,
  liftResults,
  nextForMain,
  routineChanges,
  sessionTotals,
} from '@/domain/lifting/summary';
import type { WorkoutSession } from '@/domain/log';
import { useHealth } from '@/state/HealthContext';
import { useHealthWrite } from '@/state/useHealthWrite';
import { useLog, useLogActions } from '@/state/LogContext';
import { useFormula, useLiftLog } from '@/state/useLifting';
import { effectiveProfile } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { Button, Column, Row, ShareIcon, Text } from '@/ui/kit';
import { HeaderButton } from '@/ui/lift/HeaderButton';
import { ChangesPrompt } from '@/ui/lift/summary/ChangesPrompt';
import { EditSets } from '@/ui/lift/summary/EditSets';
import { healthText, RetryHealth } from '@/ui/lift/summary/HealthStatus';
import { size } from '@/ui/tokens';
import { shareView } from '@/ui/lift/summary/share';
import { LiftResults } from '@/ui/lift/summary/LiftResults';
import { SummaryCard } from '@/ui/lift/summary/SummaryCard';
import { settle } from '@/ui/lift/workout/useSettled';

/** Back to Today with no lifting screen left behind it. */
function goToToday() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}

/** `past`: opened from History, a lift or the finished day, so it goes back there. After a workout it goes to Today. */
function Summary({ session, past }: { session: WorkoutSession; past: boolean }) {
  const { putSession, putRoutine } = useLogActions();
  const sessions = useLog((s) => s.log.sessions);
  const routines = useLog((s) => s.log.routines);
  const programs = useLog((s) => s.log.programs);
  const lifting = useLog((s) => s.log.lifting);
  const profile = useLog((s) => s.log.profile);
  const { extras } = useHealth();
  const formula = useFormula();
  const liftLog = useLiftLog(session.day);
  const unit = profile.weightUnit;
  // Read once on arrival: after the Health result is stored the session no longer counts as fresh.
  const [fresh] = useState(() => isFresh(session, Date.now()));
  const [editing, setEditing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);

  const totals = sessionTotals(session);
  const prs = sessionPrs(sessions, session, formula);
  const kcal = session.health?.kcal ?? liftingKcal(totals.minutes, effectiveProfile(profile, extras).weightKg);
  const { saving, retry } = useHealthWrite(session, fresh, kcal);

  const routine = routines.find((r) => r.id === session.program?.routineId) ?? null;
  const program = programs.find((p) => p.id === session.program?.programId) ?? null;
  const next = nextForMain(session, sessions, unit, lifting, routine, program);
  const results = liftResults(session, sessions, unit, lifting, routine, program);
  const then = routine && routineThen(routine, session, liftLog);
  const changes =
    routine && then && fresh && !session.changesAnswered ? keepable(routineChanges(session, then), routine, then) : [];

  const answer = () => putSession({ ...session, changesAnswered: true });
  const health = healthText(session.health, saving);
  const saved = session.health?.status === 'saved' || session.health?.status === 'linked';

  const share = async () => {
    setSharing(true);
    setShareFailed(!(await shareView(cardRef)));
    setSharing(false);
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          ...(past ? { title: 'Workout', gestureEnabled: true, headerBackVisible: true } : null),
          headerRight: () => (
            <HeaderButton
              title={editing ? 'Done' : 'Edit'}
              label={editing ? 'Done editing' : 'Edit sets'}
              // A number that is still being typed is saved first.
              onPress={() => settle(() => setEditing((on) => !on))}
              testID="summary-edit"
            />
          ),
        }}
      />
      <Column gap="m">
        <SummaryCard
          cardRef={cardRef}
          session={session}
          unit={unit}
          totals={totals}
          prs={prs}
          equipmentOf={(pr) => session.exercises.find((e) => sameExercise(e, pr))?.plan?.equipment}
          next={next}
          status={saved ? health : null}
          kcal={kcal}
        />
        {results.length > 0 && !editing ? <LiftResults results={results} /> : null}
        {editing ? <EditSets session={session} unit={unit} onChange={putSession} /> : null}
        <Column gap="m">
          {health && !saved ? (
            <Row minHeight={size.tap} alignItems="center" borderTopWidth={1} borderBottomWidth={1} borderColor="hairline">
              <Text flex={1} tone="muted" testID="summary-health">
                {health}
              </Text>
            </Row>
          ) : null}
          {session.health?.status === 'failed' && !saving && Platform.OS === 'ios' ? (
            <RetryHealth onRetry={retry} disabled={saving} />
          ) : null}
          {changes.length > 0 && routine ? (
            <ChangesPrompt
              question={changesQuestion(changes, routine.name)}
              many={changes.length > 1}
              onJustToday={answer}
              onKeep={() => {
                putRoutine(applyChanges(routine, changes));
                answer();
              }}
            />
          ) : null}
          {shareFailed ? <Text tone="muted">{"Couldn't make the picture. Try again."}</Text> : null}
          {editing ? null : (
            <Row gap="s">
              {Platform.OS === 'web' ? null : (
                <Column flex={1}>
                  <Button
                    title="Share"
                    kind="secondary"
                    icon={ShareIcon}
                    disabled={sharing}
                    onPress={share}
                    testID="summary-share"
                  />
                </Column>
              )}
              <Column flex={1}>
                <Button
                  title="Done"
                  compact
                  onPress={past && router.canGoBack() ? () => router.back() : goToToday}
                  testID="summary-done"
                />
              </Column>
            </Row>
          )}
        </Column>
      </Column>
    </Screen>
  );
}

export default function WorkoutSummary() {
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  if (!ready) return <Screen>{null}</Screen>;
  const session = sessions.find((s) => s.id === params.id && s.kind === 'lift' && s.endedAt !== null);
  if (!session) return <Redirect href="/lift" />;
  return <Summary key={session.id} session={session} past={params.from === 'past'} />;
}
