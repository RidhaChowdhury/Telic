import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, type View } from 'react-native';

import { liftingKcal, sameExercise, sessionPrs } from '@/domain/lifting';
import {
  applyChanges,
  changesQuestion,
  isFresh,
  nextForMain,
  routineChanges,
  sessionTotals,
} from '@/domain/lifting/summary';
import type { WorkoutSession } from '@/domain/log';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { effectiveProfile } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { Button, Column, Row, ShareIcon, Text } from '@/ui/kit';
import { ChangesPrompt } from '@/ui/lift/summary/ChangesPrompt';
import { EditSets } from '@/ui/lift/summary/EditSets';
import { HealthStatus } from '@/ui/lift/summary/HealthStatus';
import { shareView } from '@/ui/lift/summary/share';
import { SummaryCard } from '@/ui/lift/summary/SummaryCard';
import { useHealthWrite } from '@/ui/lift/summary/useHealthWrite';

/** Back to Today with no lifting screen left behind it. */
function goToToday() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}

function Summary({ session }: { session: WorkoutSession }) {
  const { state, putSession, putRoutine } = useLog();
  const { extras } = useHealth();
  const unit = state.profile.weightUnit;
  // Read once on arrival: after the Health result is stored the session no longer counts as fresh.
  const [fresh] = useState(() => isFresh(session, Date.now()));
  const [editing, setEditing] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);

  const totals = sessionTotals(session);
  const prs = sessionPrs(state.sessions, session);
  const next = nextForMain(session, state.sessions, unit);
  const kcal = session.health?.kcal ?? liftingKcal(totals.minutes, effectiveProfile(state.profile, extras).weightKg);
  const { saving, retry } = useHealthWrite(session, fresh, kcal);

  const routine = state.routines.find((r) => r.id === session.program?.routineId) ?? null;
  const changes = fresh && !answered ? routineChanges(session, routine) : [];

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
              style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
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
          kcal={kcal}
        />
        {editing ? <EditSets session={session} unit={unit} onChange={putSession} /> : null}
        <Column gap="m">
          <HealthStatus link={session.health} saving={saving} canRetry={fresh} onRetry={retry} />
          {changes.length > 0 && routine ? (
            <ChangesPrompt
              question={changesQuestion(changes, routine.name)}
              many={changes.length > 1}
              onJustToday={() => setAnswered(true)}
              onKeep={() => {
                putRoutine(applyChanges(routine, changes));
                setAnswered(true);
              }}
            />
          ) : null}
          {shareFailed ? <Text tone="muted">{"Couldn't make the picture. Try again."}</Text> : null}
          <Row gap="s">
            {Platform.OS === 'web' ? null : (
              <Column flex={1}>
                <Button title="Share" kind="secondary" icon={ShareIcon} disabled={sharing} onPress={share} testID="summary-share" />
              </Column>
            )}
            <Column flex={1}>
              <Button title="Done" onPress={goToToday} testID="summary-done" />
            </Column>
          </Row>
        </Column>
      </Column>
    </Screen>
  );
}

export default function WorkoutSummary() {
  const params = useLocalSearchParams<{ id: string }>();
  const { ready, state } = useLog();
  if (!ready) return <Screen>{null}</Screen>;
  const session = state.sessions.find((s) => s.id === params.id && s.kind === 'lift' && s.endedAt !== null);
  if (!session) return <Redirect href="/lift" />;
  return <Summary key={session.id} session={session} />;
}
