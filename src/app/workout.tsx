import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { fromKg, toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '@/domain/log';
import {
  COMMON_LIFTS,
  DEFAULT_REST_SEC,
  doneSets,
  expandRoutine,
  formatSeconds,
  KM_PER_MI,
  knownExercises,
  newExercise,
  pacePerKm,
  ROUTINES,
  routineSeconds,
  volumeKg,
} from '@/domain/workout';
import { useLog } from '@/state/LogContext';
import { openSession } from '@/state/logStore';
import { useToday } from '@/state/useToday';
import { Button, Card, Divider, Label, Segmented, Screen } from '@/ui/components';
import { NumberField, TextField } from '@/ui/fields';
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
            onPress={() => (planned.kind === 'walk' ? begin('run', 'Walk') : begin(planned.kind, planned.title, planned.routineId))}
          />
        </Card>
      </View>
      <View style={{ gap: space.s }}>
        <Label>Or start</Label>
        <Button title="Lifting" kind="secondary" onPress={() => begin('lift', 'Lifting')} />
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

function SetRow({
  set,
  index,
  unit,
  onChange,
  onTick,
}: {
  set: LiftSet;
  index: number;
  unit: 'lb' | 'kg';
  onChange: (s: LiftSet) => void;
  onTick: () => void;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
      <Text style={[type.small, { color: p.muted, width: 18 }]}>{index + 1}</Text>
      <NumberField
        value={set.weightKg === null ? null : fromKg(set.weightKg, unit)}
        decimals={1}
        width={76}
        suffix={unit}
        accessibilityLabel={`Set ${index + 1} weight`}
        onCommit={(v) => onChange({ ...set, weightKg: v === null ? null : toKg(v, unit) })}
      />
      <NumberField
        value={set.reps}
        width={56}
        suffix="reps"
        accessibilityLabel={`Set ${index + 1} reps`}
        onCommit={(v) => onChange({ ...set, reps: v })}
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: set.done }}
        accessibilityLabel={`Set ${index + 1} done`}
        onPress={onTick}
        style={{
          marginLeft: 'auto',
          width: 36,
          height: 36,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: set.done ? p.ink : p.hairline,
          backgroundColor: set.done ? p.ink : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={[type.bodyStrong, { color: set.done ? p.page : p.muted }]}>{set.done ? '✓' : ''}</Text>
      </Pressable>
    </View>
  );
}

function Lift({ session }: { session: WorkoutSession }) {
  const p = usePalette();
  const { state, putSession } = useLog();
  const unit = state.profile.weightUnit;
  const now = useTick();
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [name, setName] = useState('');
  const rest = restUntil ? Math.max(0, Math.round((restUntil - now) / 1000)) : 0;

  const setExercises = (exercises: readonly LiftExercise[]) => putSession({ ...session, exercises });
  const updateSet = (ei: number, si: number, s: LiftSet) =>
    setExercises(session.exercises.map((e, i) => (i === ei ? { ...e, sets: e.sets.map((x, j) => (j === si ? s : x)) } : e)));
  const addExercise = (n: string) => {
    if (!n.trim()) return;
    setExercises([...session.exercises, newExercise(state.sessions, n)]);
    setName('');
  };
  const used = new Set(session.exercises.map((e) => e.name.toLowerCase()));
  const suggestions = [...knownExercises(state.sessions), ...COMMON_LIFTS]
    .filter((n, i, all) => !used.has(n.toLowerCase()) && all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i)
    .slice(0, 8);

  return (
    <>
      {rest > 0 && (
        <Card>
          <Label>Rest</Label>
          <Text style={[type.value, { color: p.ink, fontSize: 36 }]}>{formatSeconds(rest)}</Text>
          <Button title="Skip rest" kind="secondary" onPress={() => setRestUntil(null)} />
        </Card>
      )}
      {session.exercises.map((e, ei) => (
        <View key={`${e.name}-${ei}`} style={{ gap: space.s }}>
          <Label>{e.name}</Label>
          <Card>
            {e.sets.map((s, si) => (
              <SetRow
                key={si}
                set={s}
                index={si}
                unit={unit}
                onChange={(next) => updateSet(ei, si, next)}
                onTick={() => {
                  updateSet(ei, si, { ...s, done: !s.done });
                  if (!s.done) setRestUntil(Date.now() + DEFAULT_REST_SEC * 1000);
                }}
              />
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const last = e.sets[e.sets.length - 1];
                const sets = [...e.sets, { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null, done: false }];
                setExercises(session.exercises.map((x, i) => (i === ei ? { ...x, sets } : x)));
              }}
            >
              <Text style={[type.small, { color: p.muted, textDecorationLine: 'underline', paddingTop: space.xs }]}>Add a set</Text>
            </Pressable>
          </Card>
        </View>
      ))}
      <View style={{ gap: space.s }}>
        <Label>Add exercise</Label>
        <TextField value={name} onChangeText={setName} placeholder="Exercise name" onSubmit={() => addExercise(name)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {suggestions.map((n) => (
            <Pressable
              key={n}
              onPress={() => addExercise(n)}
              accessibilityRole="button"
              style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: p.hairline }}
            >
              <Text style={[type.small, { color: p.ink }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[type.small, { color: p.muted }]}>Weights and reps fill in from your last session. Tick a set to start the rest timer.</Text>
      </View>
      <Text style={[type.small, { color: p.muted }]}>
        {doneSets(session.exercises)} sets done · {Math.round(fromKg(volumeKg(session.exercises), unit)).toLocaleString('en-US')} {unit} volume
      </Text>
    </>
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
      {session.kind === 'lift' && <Lift session={session} />}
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
