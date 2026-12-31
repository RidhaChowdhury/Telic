import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';

import type { WorkoutSession } from '@/domain/log';
import { expandRoutine, formatSeconds, KM_PER_MI, pacePerKm, ROUTINES, routineSeconds } from '@/domain/workout';
import { useLog, useLogActions } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { useToday } from '@/state/useToday';
import { Screen } from '@/ui/components';
import { NumberField } from '@/ui/fields';
import { Button, Card, Column, Hairline, Label, Row, Text } from '@/ui/kit';
import { size } from '@/ui/theme';

function useTick(ms = 1000): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

const elapsedSec = (s: WorkoutSession, now: number) => Math.max(0, (now - new Date(s.startedAt).getTime()) / 1000);

function Chooser() {
  const { startSession } = useLogActions();
  const [now] = useState(() => new Date());
  const view = useToday('workout', now);
  const planned = view.plan.session;
  const begin = (...a: Parameters<typeof startSession>) => startSession(...a);
  return (
    <Screen>
      <Column gap="s">
        <Label>{"Today's plan"}</Label>
        <Card>
          <Text variant="title">{planned.title}</Text>
          <Text tone="muted">{planned.detail}</Text>
          <Button
            title="Start this"
            onPress={() => {
              if (planned.kind === 'walk') begin('run', 'Walk');
              else if (planned.kind === 'lift') router.replace('/lift');
              else begin(planned.kind, planned.title, planned.routineId);
            }}
          />
        </Card>
      </Column>
      <Column gap="s">
        <Label>Or start</Label>
        <Button title="Lifting" kind="secondary" onPress={() => router.replace('/lift')} />
        <Button title="Run" kind="secondary" onPress={() => begin('run', 'Run')} />
        {ROUTINES.map((r) => (
          <Button
            key={r.id}
            title={`${r.title}, ${Math.round(routineSeconds(r) / 60)} min`}
            kind="secondary"
            onPress={() => begin('mobility', r.title, r.id)}
          />
        ))}
      </Column>
    </Screen>
  );
}

function Run({ session }: { session: WorkoutSession }) {
  const { putSession } = useLogActions();
  const now = useTick();
  const miles = useLog((s) => s.log.profile.weightUnit) === 'lb';
  const run = session.run ?? { distanceKm: null, durationSec: null };
  const elapsed = elapsedSec(session, now);
  const pace = pacePerKm(run.distanceKm, run.durationSec ?? elapsed);
  const shownDist = run.distanceKm === null ? null : miles ? run.distanceKm / KM_PER_MI : run.distanceKm;
  return (
    <Card>
      <Label>Time</Label>
      <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit>
        {formatSeconds(run.durationSec ?? elapsed)}
      </Text>
      <Hairline />
      <Row alignItems="center" justifyContent="space-between" gap="m">
        <Text>Distance</Text>
        <NumberField
          value={shownDist}
          decimals={2}
          suffix={miles ? 'mi' : 'km'}
          accessibilityLabel="Distance"
          onCommit={(v) => putSession({ ...session, run: { ...run, distanceKm: v === null ? null : miles ? v * KM_PER_MI : v } })}
        />
      </Row>
      {pace !== null && (
        <Text variant="strong">
          Pace {formatSeconds(miles ? pace * KM_PER_MI : pace)} per {miles ? 'mile' : 'km'}
        </Text>
      )}
      <Text variant="small" tone="muted">
        Running with your watch? Its workout comes in from Apple Health too, so you can skip this and just finish.
      </Text>
    </Card>
  );
}

function Mobility({ session }: { session: WorkoutSession }) {
  const { putSession } = useLogActions();
  const now = useTick(250);
  const routine = ROUTINES.find((r) => r.id === session.mobility?.routineId) ?? ROUTINES[0]!;
  const holds = expandRoutine(routine);
  const done = new Set(session.mobility?.done ?? []);
  const current = holds.findIndex((_, i) => !done.has(i));
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const hold = current >= 0 ? holds[current] : undefined;
  const left = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : (hold?.seconds ?? 0);

  const markDone = (i: number) => {
    setEndsAt(null);
    putSession({ ...session, mobility: { routineId: routine.id, done: [...done, i] } });
  };

  // Move to the next hold when the timer runs out.
  useEffect(() => {
    if (endsAt === null || current < 0 || now < endsAt) return;
    const t = setTimeout(() => markDone(current), 0);
    return () => clearTimeout(t);
  }, [now, endsAt, current]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {hold ? (
        <Card>
          <Label>{`${current + 1} of ${holds.length}`}</Label>
          <Text variant="title">{hold.name}</Text>
          <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit>
            {formatSeconds(left)}
          </Text>
          {endsAt === null ? (
            <Button title="Start hold" onPress={() => setEndsAt(Date.now() + hold.seconds * 1000)} />
          ) : (
            <Button title="Pause" kind="quiet" onPress={() => setEndsAt(null)} />
          )}
          <Button title="Next" kind="quiet" onPress={() => markDone(current)} />
        </Card>
      ) : (
        <Card>
          <Text variant="title">Routine complete.</Text>
        </Card>
      )}
      <Column>
        {holds.map((h, i) => (
          <Column key={i}>
            <Hairline />
            <Column minHeight={size.row} justifyContent="center" paddingVertical="s">
              <Text tone={done.has(i) ? 'muted' : 'ink'} textDecorationLine={done.has(i) ? 'line-through' : 'none'}>
                {h.name} · {h.seconds}s
              </Text>
            </Column>
          </Column>
        ))}
      </Column>
    </>
  );
}

export default function Workout() {
  const session = useLog((s) => openSession(s.log));
  const { putSession, removeSession } = useLogActions();
  const now = useTick();
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!session) return <Chooser />;
  if (session.kind === 'lift') return <Redirect href="/lift/workout" />;

  const finish = () => {
    const end = new Date();
    const run =
      session.run && session.run.durationSec === null
        ? { ...session.run, durationSec: Math.round(elapsedSec(session, end.getTime())) }
        : session.run;
    putSession({ ...session, run, endedAt: end.toISOString() });
    router.back();
  };

  return (
    <Screen>
      <Column gap="xs">
        <Text variant="largeTitle" role="heading">
          {session.title}
        </Text>
        <Text variant="small" tone="muted">
          Started {formatSeconds(elapsedSec(session, now))} ago
        </Text>
      </Column>
      {session.kind === 'run' && <Run session={session} />}
      {session.kind === 'mobility' && <Mobility session={session} />}
      <Button title="Finish workout" onPress={finish} testID="session-finish" />
      {confirmDiscard ? (
        <Column gap="s">
          <Text variant="strong">Delete this workout? This cannot be undone.</Text>
          <Row gap="s">
            <Column flex={1}>
              <Button
                title="Delete it"
                kind="secondary"
                onPress={() => {
                  removeSession(session.id);
                  router.back();
                }}
              />
            </Column>
            <Column flex={1}>
              <Button title="Keep it" kind="secondary" onPress={() => setConfirmDiscard(false)} />
            </Column>
          </Row>
        </Column>
      ) : (
        <Button title="Discard" kind="secondary" onPress={() => setConfirmDiscard(true)} />
      )}
    </Screen>
  );
}
