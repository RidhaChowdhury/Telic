import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import type { Focus } from '@/domain/context';
import { formatClock, startOfDay } from '@/domain/dates';
import { entryNutrients, type WorkoutKind } from '@/domain/log';
import { answer, snooze } from '@/domain/questions';
import { formatSeconds, ROUTINES, sessionMinutes } from '@/domain/workout';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { foodOn } from '@/state/logStore';
import { useToday, type TodayView } from '@/state/useToday';
import { Button, Card, Chip, Divider, Label, Meter, Screen } from '@/ui/components';
import { BAND_LABEL, space, type, usePalette } from '@/ui/theme';

const kcal = (n: number) => Math.round(n).toLocaleString('en-US');

/** Re-render once a minute so the second card follows the time of day. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function DailyCall({ view }: { view: TodayView }) {
  const p = usePalette();
  const { directive } = useHealth();
  const { plan, result } = view;
  const color = plan.band ? p.band[plan.band] : p.muted;
  return (
    <Card>
      <Label>{"Today's call"}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s }}>
        <Text style={[type.value, { color: p.ink, fontSize: 40 }]}>{result?.score ?? '--'}</Text>
        <Text style={[type.title, { color }]}>{plan.band ? BAND_LABEL[plan.band] : 'No score yet'}</Text>
      </View>
      <Text style={[type.title, { color: p.ink, fontSize: 22 }]}>{plan.session.title}</Text>
      <Text style={[type.body, { color: p.ink }]}>{plan.session.detail}</Text>
      {plan.food ? (
        <Text style={[type.body, { color: p.ink }]}>
          Eat about {kcal(plan.food.kcal)} kcal with {plan.food.proteinG} g protein.{' '}
          <Text style={{ color: p.muted }}>{plan.food.reason}.</Text>
        </Text>
      ) : (
        <Pressable onPress={() => router.push({ pathname: '/settings/[area]', params: { area: 'profile' } })} accessibilityRole="link">
          <Text style={[type.small, { color: p.muted, textDecorationLine: 'underline' }]}>
            Add your sex, birth year, height and weight under You, About you, to get a food target.
          </Text>
        </Pressable>
      )}
      {plan.reasons.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {plan.reasons.map((r) => (
            <Chip key={r.id} label={r.label} tone={r.tone} />
          ))}
        </View>
      )}
      {plan.note && <Text style={[type.small, { color: p.muted }]}>{plan.note}</Text>}
      {directive && directive.lines.length > 0 && (
        <>
          <Divider />
          {directive.lines.slice(0, 2).map((l) => (
            <Text key={l.id} style={[type.small, { color: p.ink }]}>
              {l.text}
            </Text>
          ))}
        </>
      )}
    </Card>
  );
}

function startPlanned(view: TodayView, start: (k: WorkoutKind, title: string, routineId?: string | null) => unknown) {
  const s = view.plan.session;
  if (s.kind === 'walk') start('run', 'Walk');
  else start(s.kind, s.title, s.routineId);
  router.push('/workout');
}

function SecondCard({ view, now }: { view: TodayView; now: Date }) {
  const p = usePalette();
  const { startSession, putCheck } = useLog();

  if (view.card === 'resume-workout' && view.open) {
    const elapsed = Math.max(0, Math.round((now.getTime() - new Date(view.open.startedAt).getTime()) / 1000));
    return (
      <Card>
        <Label>In progress</Label>
        <Text style={[type.bodyStrong, { color: p.ink }]}>
          {view.open.title}, {formatSeconds(elapsed)}
        </Text>
        <Button title="Resume" onPress={() => router.push('/workout')} />
      </Card>
    );
  }

  if (view.card === 'workout') {
    const s = view.plan.session;
    const routine = s.routineId ? ROUTINES.find((r) => r.id === s.routineId) : null;
    return (
      <Card>
        <Label>{view.workoutMin !== null ? `Workout around ${clock(view.workoutMin)}` : 'Workout'}</Label>
        <Text style={[type.bodyStrong, { color: p.ink }]}>{s.title}</Text>
        {routine && <Text style={[type.small, { color: p.muted }]}>{routine.title}</Text>}
        <Button title={s.kind === 'lift' ? 'Start lifting' : s.kind === 'mobility' ? 'Start routine' : 'Start timer'} onPress={() => startPlanned(view, startSession)} />
        <Button title="Something else" kind="secondary" onPress={() => router.push('/workout')} />
      </Card>
    );
  }

  if (view.card === 'recovery') {
    return (
      <Card>
        <Label>How do you feel?</Label>
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Feel ${n} of 5`}
              onPress={() => putCheck({ feel: n, viewedAt: new Date().toISOString() })}
              style={({ pressed }) => ({
                flex: 1,
                paddingVertical: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: view.check?.feel === n ? p.ink : p.hairline,
                alignItems: 'center',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={[type.bodyStrong, { color: p.ink }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[type.small, { color: p.muted }]}>1 rough, 5 great. Helps the coach read days the numbers miss.</Text>
        <Button title="See recovery details" kind="secondary" onPress={() => router.push('/recovery')} />
      </Card>
    );
  }

  const target = view.plan.food;
  return (
    <Card>
      <Label>Food today</Label>
      <Text style={[type.bodyStrong, { color: p.ink }]}>
        {kcal(view.eaten.kcal)}
        {target ? ` of ${kcal(target.kcal)} kcal` : ' kcal'} · {Math.round(view.eaten.proteinG)}
        {target ? ` of ${target.proteinG}` : ''} g protein
      </Text>
      {target && <Meter value={view.eaten.kcal} max={target.kcal} />}
      {view.eaten.source === 'apple-health' && (
        <Text style={[type.small, { color: p.muted }]}>From another app, via Apple Health.</Text>
      )}
      <Button title="Log food" onPress={() => router.push('/food')} />
    </Card>
  );
}

const clock = (min: number) => formatClock(new Date(2000, 0, 1, Math.floor(min / 60), min % 60));

function QuestionCard({ view }: { view: TodayView }) {
  const p = usePalette();
  const { state, setPrefs } = useLog();
  const q = view.question;
  if (!q) return null;
  return (
    <Card>
      <Label>Quick question</Label>
      <Text style={[type.body, { color: p.ink }]}>{q.text}</Text>
      {q.options.map((o) => (
        <Button key={o.value} title={o.label} kind="secondary" onPress={() => setPrefs(answer(state.prefs, q.id, o.value))} />
      ))}
      <Pressable onPress={() => setPrefs(snooze(state.prefs, q.id, view.today))} accessibilityRole="button">
        <Text style={[type.small, { color: p.muted, textAlign: 'center', paddingTop: space.xs }]}>Ask me later</Text>
      </Pressable>
    </Card>
  );
}

function Timeline({ view }: { view: TodayView }) {
  const p = usePalette();
  const { state } = useLog();
  const items = [
    ...foodOn(state, view.today).map((f) => ({
      at: f.at,
      text: `${f.item.name}${f.quantity !== 1 ? ` × ${f.quantity}` : ''}`,
      value: `${kcal(entryNutrients(f).kcal)} kcal`,
    })),
    ...state.sessions
      .filter((s) => s.day === view.today && s.endedAt)
      .map((s) => ({ at: s.startedAt, text: s.title, value: `${Math.round(sessionMinutes(s))} min` })),
    ...(view.metrics?.workouts ?? []).map((w) => ({
      at: w.start.toISOString(),
      text: `${w.activity} (Apple Health)`,
      value: `${Math.round(w.durationMin)} min`,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (items.length === 0) return null;
  return (
    <View style={{ gap: space.s }}>
      <Label>Today so far</Label>
      <Card>
        {items.map((it, i) => (
          <View key={`${it.at}-${i}`} style={{ flexDirection: 'row', gap: space.s }}>
            <Text style={[type.small, { color: p.muted, width: 64, fontVariant: ['tabular-nums'] }]}>{formatClock(new Date(it.at))}</Text>
            <Text style={[type.small, { color: p.ink, flex: 1 }]}>{it.text}</Text>
            <Text style={[type.small, { color: p.ink }]}>{it.value}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

export default function Today() {
  const p = usePalette();
  const params = useLocalSearchParams<{ focus?: string }>();
  const focus: Focus = params.focus === 'recovery' || params.focus === 'workout' ? params.focus : null;
  const now = useMinuteClock();
  const { status, error, refresh, sources } = useHealth();
  const { ready } = useLog();
  const view = useToday(focus, now);

  if (!ready || status === 'idle' || (status === 'loading' && !view.result)) {
    return (
      <Screen>
        <ActivityIndicator color={p.muted} style={{ marginTop: 120 }} />
      </Screen>
    );
  }

  const dateLabel = startOfDay(view.today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading'}>
      <View style={{ gap: space.xs }}>
        <Text style={[type.small, { color: p.muted }]}>{dateLabel}</Text>
        {sources[0]?.id === 'demo' && <Text style={[type.small, { color: p.muted }]}>Showing demo data</Text>}
        {(status === 'unavailable' || status === 'error') && (
          <Text style={[type.small, { color: p.muted }]}>
            {status === 'error'
              ? `Could not read Apple Health: ${error}`
              : 'No health data yet. Logging still works; turn on demo data in Settings to see a score.'}
          </Text>
        )}
      </View>

      <DailyCall view={view} />
      <SecondCard view={view} now={now} />
      <QuestionCard view={view} />

      <View style={{ flexDirection: 'row', gap: space.s }}>
        <View style={{ flex: 1 }}>
          <Button title="Recovery" kind="secondary" onPress={() => router.push('/recovery')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Food" kind="secondary" onPress={() => router.push('/food')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Workout" kind="secondary" onPress={() => router.push('/workout')} />
        </View>
      </View>

      <Timeline view={view} />
    </Screen>
  );
}
