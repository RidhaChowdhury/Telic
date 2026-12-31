import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { MIN_BASELINE_DAYS, nightsIn } from '@/domain/baseline';
import type { Focus } from '@/domain/context';
import { formatClock, startOfDay } from '@/domain/dates';
import { entryNutrients, type WorkoutKind } from '@/domain/log';
import type { PlannedSession } from '@/domain/plan';
import { answer, snooze } from '@/domain/questions';
import { usualScore } from '@/domain/score';
import { formatSeconds, ROUTINES, sessionMinutes } from '@/domain/workout';
import { useHealth } from '@/state/HealthContext';
import { useLog, useLogActions } from '@/state/LogContext';
import { foodOn } from '@/state/food';
import { useToday, type TodayView } from '@/state/useToday';
import { useWater } from '@/state/useWater';
import { Meter, ScoreBlock, Screen } from '@/ui/components';
import { Button, Card, Column, Hairline, ListRow, PageTitle, Row, Text, WaterIcon } from '@/ui/kit';
import { radius, size } from '@/ui/tokens';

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

const pressed = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.6 : 1 });

function Recovery({ view, reading }: { view: TodayView; reading: boolean }) {
  const { days, results, directive } = useHealth();
  const onSkipped = useLog((s) => s.log.prefs.onSkippedWorkout);
  const { plan, result } = view;
  const nights = nightsIn(days, view.today);
  const learning = nights < MIN_BASELINE_DAYS;
  if (!learning && result && result.score !== null) {
    // A skipped day can hold a Push day at moderate, so don't say to go hard over it.
    const heldBack = plan.band === 'push' && plan.note !== null && onSkipped === 'adjust';
    const usual = usualScore(results, view.today);
    return <ScoreBlock result={result} usual={usual} sentence={heldBack ? undefined : directive?.call} readings />;
  }
  // The coach's line is about the latest day read, so only use it when that day is today.
  // With a score held back for lack of history, it would be the band's advice, so leave it out.
  const missing = [
    result && result.score === null && directive?.training,
    learning ? `${nights} of ${MIN_BASELINE_DAYS} nights in.` : null,
  ];
  return (
    <ScoreBlock
      // A sleep-only score can exist this early; never colour the day from it.
      result={result && { ...result, score: null, band: null }}
      sentence={reading ? 'Reading Apple Health' : 'No score yet'}
      detail={reading ? undefined : missing.filter(Boolean).join(' ')}
      readings
    />
  );
}

/** "Easy run, 30 minutes" reads as a name in large type and its length under it. */
function TrainTile({ session }: { session: PlannedSession }) {
  const [name, length] = session.title.split(', ');
  return (
    <Card flex={1} gap={0}>
      <Text variant="label">Train</Text>
      <Text variant="tileValue" numberOfLines={2} adjustsFontSizeToFit>
        {name}
      </Text>
      <Text variant="caption" tone="muted">
        {length ?? `${session.minutes} minutes`}
      </Text>
    </Card>
  );
}

function EatTile({ food, noFood }: Pick<TodayView['plan'], 'food' | 'noFood'>) {
  return (
    <Card flex={1} gap={0}>
      <Text variant="label">Eat</Text>
      {food ? (
        <>
          <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit>
            {kcal(food.kcal)}
          </Text>
          <Text variant="caption" tone="muted">
            kcal · {food.proteinG} g protein
          </Text>
        </>
      ) : (
        <Pressable
          onPress={() => router.push({ pathname: '/settings/[area]', params: { area: 'profile' } })}
          accessibilityRole="link"
          style={pressed}
        >
          <Column
            minHeight={size.tap}
            marginTop="s"
            padding="s"
            justifyContent="center"
            backgroundColor="lift"
            borderWidth={1}
            borderColor="hairline"
            borderRadius="m"
          >
            <Text variant="label" textAlign="center">
              {noFood === 'under_18'
                ? 'Calorie targets start the year after you turn 18'
                : 'Add weight and height to get a target'}
            </Text>
          </Column>
        </Pressable>
      )}
    </Card>
  );
}

/** A ruled line of the plan, with an optional muted key on the left. */
function PlanRow({ lead, text }: { lead?: string; text: string }) {
  return (
    <Column>
      <Hairline />
      <Row minHeight={size.row} alignItems="center" gap="gap" paddingVertical="s">
        {lead ? (
          <Text variant="meta" minWidth={size.rowKey}>
            {lead}
          </Text>
        ) : null}
        <Text variant="small" flex={1}>
          {text}
        </Text>
      </Row>
    </Column>
  );
}

function DailyCall({ view, reading }: { view: TodayView; reading: boolean }) {
  const { directive } = useHealth();
  const { plan } = view;
  return (
    <Column testID="daily-call" gap="gap">
      <Recovery view={view} reading={reading} />
      <Row gap="gap">
        <TrainTile session={plan.session} />
        <EatTile food={plan.food} noFood={plan.noFood} />
      </Row>
      <Column>
        <PlanRow lead="Session" text={plan.session.detail} />
        {plan.food && <PlanRow text={`${plan.food.reason}.`} />}
        {plan.note && <PlanRow text={plan.note} />}
        {directive?.lines.slice(0, 2).map((l) => (
          <PlanRow key={l.id} text={l.text} />
        ))}
        <Hairline />
        <Pressable onPress={() => router.push('/coach')} accessibilityRole="button" testID="ask-why" style={pressed}>
          <Column minHeight={size.tap} justifyContent="center">
            <Text variant="strong">Ask why</Text>
          </Column>
        </Pressable>
        <Hairline />
      </Column>
    </Column>
  );
}

function startPlanned(view: TodayView, start: (k: WorkoutKind, title: string, routineId?: string | null) => unknown) {
  const s = view.plan.session;
  // Lifting starts from the program, not from a generic session.
  if (s.kind === 'lift') {
    router.push('/lift');
    return;
  }
  if (s.kind === 'walk') start('run', 'Walk');
  else start(s.kind, s.title, s.routineId);
  router.push('/workout');
}

function SecondCard({ view, now }: { view: TodayView; now: Date }) {
  const { startSession, putCheck } = useLogActions();

  if (view.card === 'resume-workout' && view.open) {
    const elapsed = Math.max(0, Math.round((now.getTime() - new Date(view.open.startedAt).getTime()) / 1000));
    return (
      <Card>
        <Text variant="label">In progress</Text>
        <Text variant="strong">
          {view.open.title}, {formatSeconds(elapsed)}
        </Text>
        <Button title="Resume" onPress={() => router.push(view.open?.kind === 'lift' ? '/lift/workout' : '/workout')} />
      </Card>
    );
  }

  if (view.card === 'workout') {
    const s = view.plan.session;
    const routine = s.routineId ? ROUTINES.find((r) => r.id === s.routineId) : null;
    return (
      <Column gap="s">
        <Column gap="xs">
          <Text variant="meta">{view.workoutMin !== null ? `Workout around ${clock(view.workoutMin)}` : 'Workout'}</Text>
          <Text variant="strong">{s.title}</Text>
          {routine && <Text variant="meta">{routine.title}</Text>}
        </Column>
        <Button
          title={s.kind === 'lift' ? 'Start lifting' : s.kind === 'mobility' ? 'Start routine' : 'Start timer'}
          onPress={() => startPlanned(view, startSession)}
        />
        <Button title="Something else" kind="secondary" onPress={() => router.push('/workout')} />
      </Column>
    );
  }

  if (view.card === 'recovery') {
    // The score itself is in the block at the top; this is where you say how you feel.
    return (
      <Card testID="recovery-card">
        <Text variant="label">How do you feel?</Text>
        <Row gap="xs">
          {[1, 2, 3, 4, 5].map((n) => {
            const on = view.check?.feel === n;
            return (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityLabel={`Feel ${n} of 5`}
                onPress={() => putCheck({ feel: n, viewedAt: new Date().toISOString() })}
                style={({ pressed }) => ({ flex: 1, borderRadius: radius.m, opacity: pressed ? 0.7 : 1 })}
              >
                <Column
                  height={size.control}
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="m"
                  borderWidth={1}
                  borderColor={on ? 'ink' : 'hairline'}
                  backgroundColor={on ? 'ink' : 'lift'}
                >
                  <Text variant="strong" tone={on ? 'onInk' : 'ink'}>
                    {n}
                  </Text>
                </Column>
              </Pressable>
            );
          })}
        </Row>
        <Text variant="meta">1 rough, 5 great. Helps the coach read days the numbers miss.</Text>
        <Button title="See recovery details" kind="quiet" onPress={() => router.push('/recovery')} />
      </Card>
    );
  }

  const target = view.plan.food;
  return (
    <Card>
      <Text variant="label">Food today</Text>
      <Text variant="strong">
        {kcal(view.eaten.kcal)}
        {target ? ` of ${kcal(target.kcal)} kcal` : ' kcal'} · {Math.round(view.eaten.proteinG)}
        {target ? ` of ${target.proteinG}` : ''} g protein
      </Text>
      {target && <Meter value={view.eaten.kcal} max={target.kcal} />}
      {view.eaten.source === 'apple-health' && <Text variant="meta">From another app, via Apple Health.</Text>}
      <Button title="Log food" onPress={() => router.push('/food')} />
    </Card>
  );
}

const clock = (min: number) => formatClock(new Date(2000, 0, 1, Math.floor(min / 60), min % 60));

function QuestionCard({ view }: { view: TodayView }) {
  const prefs = useLog((s) => s.log.prefs);
  const { setPrefs } = useLogActions();
  const q = view.question;
  if (!q) return null;
  return (
    <Card>
      <Text variant="label">Quick question</Text>
      <Text>{q.text}</Text>
      {q.options.map((o) => (
        <Button key={o.value} title={o.label} kind="quiet" onPress={() => setPrefs(answer(prefs, q.id, o.value))} />
      ))}
      <Pressable onPress={() => setPrefs(snooze(prefs, q.id, view.today))} accessibilityRole="button" style={pressed}>
        <Column minHeight={size.tap} alignItems="center" justifyContent="center">
          <Text variant="meta">Ask me later</Text>
        </Column>
      </Pressable>
    </Card>
  );
}

/** Not drawn until the log is read: "0 oz" on a day with water in it would be false. */
function Water() {
  const water = useWater();
  if (!water.ready) return null;
  return (
    <Column>
      <Hairline />
      <ListRow
        icon={WaterIcon}
        label="Water"
        detail={water.progress}
        chevron
        onPress={() => router.push('/add/water')}
        testID="today-water"
      />
    </Column>
  );
}

function Timeline({ view }: { view: TodayView }) {
  const food = useLog((s) => s.log.food);
  const sessions = useLog((s) => s.log.sessions);
  const items = [
    ...foodOn({ food }, view.today).map((f) => ({
      at: f.at,
      text: `${f.item.name}${f.quantity !== 1 ? ` × ${f.quantity}` : ''}`,
      value: `${kcal(entryNutrients(f).kcal)} kcal`,
    })),
    ...sessions
      .filter((s) => s.day === view.today && s.endedAt)
      .map((s) => ({ at: s.startedAt, text: s.title, value: `${Math.round(sessionMinutes(s, new Date(s.endedAt!)))} min` })),
    ...(view.metrics?.workouts ?? []).map((w) => ({
      at: w.start.toISOString(),
      text: `${w.activity} (Apple Health)`,
      value: `${Math.round(w.durationMin)} min`,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (items.length === 0) return null;
  return (
    <Column>
      <Column paddingBottom="s">
        <Text variant="label">Today so far</Text>
      </Column>
      {items.map((it, i) => (
        <Column key={`${it.at}-${i}`}>
          <Hairline />
          <Row minHeight={size.row} alignItems="center" gap="s" paddingVertical="s">
            {/* Wide enough for "12:30 PM", so the names line up. */}
            <Text variant="meta" width={size.button + size.iconSmall}>
              {formatClock(new Date(it.at))}
            </Text>
            <Text variant="small" flex={1}>
              {it.text}
            </Text>
            <Text variant="small">{it.value}</Text>
          </Row>
        </Column>
      ))}
    </Column>
  );
}

export default function Today() {
  const params = useLocalSearchParams<{ focus?: string }>();
  const focus: Focus = params.focus === 'recovery' || params.focus === 'workout' ? params.focus : null;
  const now = useMinuteClock();
  const { status, refresh, sources } = useHealth();
  const view = useToday(focus, now);
  // Today renders at once; Apple Health fills in when it answers (no spinner gate).
  const reading = status === 'loading' || status === 'idle';

  const dateLabel = startOfDay(view.today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading' && !!view.result}>
      <Column gap="xs">
        <PageTitle eyebrow={dateLabel} title="Today" />
        {sources[0]?.id === 'demo' && <Text variant="meta">Showing demo data</Text>}
        {(status === 'unavailable' || status === 'error') && (
          <Text variant="meta">
            {status === 'error'
              ? 'Couldn’t read Apple Health. Pull down to try again.'
              : 'No Apple Health data yet. Logging still works, and the call fills in as data arrives.'}
          </Text>
        )}
      </Column>

      <Column gap="gap">
        <DailyCall view={view} reading={reading} />
        <SecondCard view={view} now={now} />
        <QuestionCard view={view} />
        <Water />
      </Column>
      <Timeline view={view} />
    </Screen>
  );
}
