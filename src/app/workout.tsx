import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import type { WorkoutSession } from '@/domain/log';
import {
  expandRoutine,
  formatSeconds,
  KM_PER_MI,
  pacePerKm,
  ROUTINES,
  routineSeconds,
} from '@/domain/workout';
import { useLog } from '@/state/LogContext';
import { openSession } from '@/state/logStore';
import { useToday } from '@/state/useToday';
import { Button, Card, Divider, Label, Segmented, Screen } from '@/ui/components';
import { NumberField } from '@/ui/fields';
import { space, type, usePalette } from '@/ui/theme';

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
  const p = usePalette();
  const { startSession } = useLog();
  const [now] = useState(() => new Date());
  const view = useToday('workout', now);
  const planned = view.plan.session;
  const begin = (...a: Parameters<typeof startSession>) => startSession(...a);
  return (
    <Screen>
      <View style={{ gap: space.s }}>
        <Label>{"Today's plan"}</Label>
        <Card>
          <Text style={[type.bodyStrong, { color: p.ink }]}>{planned.title}</Text>
          <Text style={[type.small, { color: p.muted }]}>{planned.detail}</Text>
          <Button
            title="Start this"
            onPress={() => {
              if (planned.kind === 'walk') begin('run', 'Walk');
              else if (planned.kind === 'lift') router.replace('/lift');
              else begin(planned.kind, planned.title, planned.routineId);
            }}
          />
        </Card>
      </View>
      <View style={{ gap: space.s }}>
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
      </View>
    </Screen>
  );
}

function Run({ session }: { session: WorkoutSession }) {
  const p = usePalette();
  const { state, putSession } = useLog();
  const now = useTick();
  const miles = state.profile.weightUnit === 'lb';
  const run = session.run ?? { distanceKm: null, durationSec: null };
  const elapsed = elapsedSec(session, now);
  const pace = pacePerKm(run.distanceKm, run.durationSec ?? elapsed);
  const shownDist = run.distanceKm === null ? null : miles ? run.distanceKm / KM_PER_MI : run.distanceKm;
  return (
    <Card>
      <Label>Time</Label>
      <Text style={[type.value, { color: p.ink, fontSize: 44 }]}>{formatSeconds(run.durationSec ?? elapsed)}</Text>
      <Divider />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[type.body, { color: p.ink }]}>Distance</Text>
        <NumberField
          value={shownDist}
          decimals={2}
          suffix={miles ? 'mi' : 'km'}
          accessibilityLabel="Distance"
          onCommit={(v) => putSession({ ...session, run: { ...run, distanceKm: v === null ? null : miles ? v * KM_PER_MI : v } })}
        />
      </View>
      {pace !== null && (
        <Text style={[type.small, { color: p.muted }]}>
          Pace {formatSeconds(miles ? pace * KM_PER_MI : pace)} per {miles ? 'mile' : 'km'}
        </Text>
      )}
      <Text style={[type.small, { color: p.muted }]}>
        Running with your watch? Its workout comes in from Apple Health too, so you can skip this and just finish.
      </Text>
    </Card>
  );
}

function Mobility({ session }: { session: WorkoutSession }) {
  const p = usePalette();
  const { putSession } = useLog();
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
          <Text style={[type.title, { color: p.ink }]}>{hold.name}</Text>
          <Text style={[type.value, { color: p.ink, fontSize: 44 }]}>{formatSeconds(left)}</Text>
          {endsAt === null ? (
            <Button title="Start hold" onPress={() => setEndsAt(Date.now() + hold.seconds * 1000)} />
          ) : (
            <Button title="Pause" kind="secondary" onPress={() => setEndsAt(null)} />
          )}
          <Button title="Next" kind="secondary" onPress={() => markDone(current)} />
        </Card>
      ) : (
        <Card>
          <Text style={[type.bodyStrong, { color: p.ink }]}>Routine complete.</Text>
        </Card>
      )}
      <Card>
        {holds.map((h, i) => (
          <Text key={i} style={[type.small, { color: done.has(i) ? p.muted : p.ink, textDecorationLine: done.has(i) ? 'line-through' : 'none' }]}>
            {h.name} · {h.seconds}s
          </Text>
        ))}
      </Card>
    </>
  );
}

export default function Workout() {
  const p = usePalette();
  const { state, putSession, removeSession } = useLog();
  const session = openSession(state);
  const now = useTick();
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!session) return <Chooser />;
  if (session.kind === 'lift') return <Redirect href="/lift/workout" />;

  const finish = () => {
    const end = new Date();
    const run = session.run && session.run.durationSec === null ? { ...session.run, durationSec: Math.round(elapsedSec(session, end.getTime())) } : session.run;
    putSession({ ...session, run, endedAt: end.toISOString() });
    router.back();
  };

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: p.ink }]}>{session.title}</Text>
        <Text style={[type.small, { color: p.muted }]}>Started {formatSeconds(elapsedSec(session, now))} ago</Text>
      </View>
      {session.kind === 'run' && <Run session={session} />}
      {session.kind === 'mobility' && <Mobility session={session} />}
      <Button title="Finish workout" onPress={finish} />
      {confirmDiscard ? (
        <View style={{ gap: space.s }}>
          <Text style={[type.small, { color: p.muted }]}>Delete this workout? This cannot be undone.</Text>
          <Segmented
            value={null}
            options={[
              { label: 'Delete it', value: 'yes' },
              { label: 'Keep it', value: 'no' },
            ]}
            onChange={(v) => {
              if (v === 'yes') {
                removeSession(session.id);
                router.back();
              } else setConfirmDiscard(false);
            }}
          />
        </View>
      ) : (
        <Button title="Discard" kind="secondary" onPress={() => setConfirmDiscard(true)} />
      )}
    </Screen>
  );
}
