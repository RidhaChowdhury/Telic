import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, type View } from 'react-native';

import { liftingKcal, sameExercise, sessionPrs } from '@/domain/lifting';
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
import { effectiveProfile } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { Button, Column, Row, ShareIcon, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';
import { ChangesPrompt } from '@/ui/lift/summary/ChangesPrompt';
import { EditSets } from '@/ui/lift/summary/EditSets';
import { healthText, RetryHealth } from '@/ui/lift/summary/HealthStatus';
import { shareView } from '@/ui/lift/summary/share';
import { LiftResults } from '@/ui/lift/summary/LiftResults';
import { SummaryCard } from '@/ui/lift/summary/SummaryCard';

/** Back to Today with no lifting screen left behind it. */
function goToToday() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}

function Summary({ session }: { session: WorkoutSession }) {
  const { putSession, putRoutine } = useLogActions();
  const sessions = useLog((s) => s.log.sessions);
  const routines = useLog((s) => s.log.routines);
  const programs = useLog((s) => s.log.programs);
  const lifting = useLog((s) => s.log.lifting);
  const profile = useLog((s) => s.log.profile);
  const { extras } = useHealth();
  const unit = profile.weightUnit;
  // Read once on arrival: after the Health result is stored the session no longer counts as fresh.
  const [fresh] = useState(() => isFresh(session, Date.now()));
  const [editing, setEditing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);

  const totals = sessionTotals(session);
  const prs = sessionPrs(sessions, session);
  const kcal = session.health?.kcal ?? liftingKcal(totals.minutes, effectiveProfile(profile, extras).weightKg);
  const { saving, retry } = useHealthWrite(session, fresh, kcal);

  const routine = routines.find((r) => r.id === session.program?.routineId) ?? null;
  const program = programs.find((p) => p.id === session.program?.programId) ?? null;
  const next = nextForMain(session, sessions, unit, lifting, routine, program);
  const results = liftResults(session, sessions, unit, lifting, routine, program);
  const changes = fresh && !session.changesAnswered ? routineChanges(session, routine) : [];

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
          headerRight: () => (
            <Pressable
              onPress={() => setEditing((on) => !on)}
              testID="summary-edit"
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Close editing' : 'Edit sets'}
              style={{ minHeight: size.tap, minWidth: size.tap, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="strong">{editing ? 'Close' : 'Edit'}</Text>
            </Pressable>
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
              <Button title="Done" compact onPress={goToToday} testID="summary-done" />
            </Column>
          </Row>
        </Column>
      </Column>
    </Screen>
  );
}

export default function WorkoutSummary() {
  const params = useLocalSearchParams<{ id: string }>();
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  if (!ready) return <Screen>{null}</Screen>;
  const session = sessions.find((s) => s.id === params.id && s.kind === 'lift' && s.endedAt !== null);
  if (!session) return <Redirect href="/lift" />;
  return <Summary key={session.id} session={session} />;
}
