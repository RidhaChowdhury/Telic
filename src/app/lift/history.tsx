import { router } from 'expo-router';
import { useState } from 'react';

import { dayKey, shortDay } from '@/domain/dates';
import {
  liftsDone,
  liftWorkouts,
  longDay,
  monthOf,
  monthWeeks,
  openingMonth,
  shiftMonth,
  type LiftDone,
  type MonthKey,
} from '@/domain/lifting/history';
import { sessionTotals } from '@/domain/lifting/summary';
import type { WorkoutSession } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { Button, Card, Column, Hairline, ImportIcon, Label, ListRow, Text } from '@/ui/kit';
import { MonthCalendar } from '@/ui/lift/history/MonthCalendar';

const FEW_LIFTS = 6;

const open = (s: WorkoutSession) => router.push({ pathname: '/lift/summary/[id]', params: { id: s.id, from: 'past' } });
const openLift = (l: LiftDone) =>
  router.push(
    l.exerciseId
      ? { pathname: '/lift/exercise/[id]', params: { id: l.exerciseId } }
      : { pathname: '/lift/exercise/[id]', params: { id: 'by-name', name: l.name } },
  );
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Every workout by month, every lift that was done, and the way to bring in older ones. All of it is on the phone. */
export default function LiftHistory() {
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  const [today] = useState(() => dayKey(new Date()));
  // Null: where it opens. That can still change while an import comes in.
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [allLifts, setAllLifts] = useState(false);

  if (!ready) return <Screen>{null}</Screen>;

  // The React Compiler memoizes these.
  const workouts = liftWorkouts(sessions);
  const lifts = liftsDone(workouts);
  const month = picked ?? openingMonth(workouts, today);
  const weeks = monthWeeks(workouts, month);
  const inMonth = weeks.flat().reduce((n, d) => n + (d?.workouts.length ?? 0), 0);
  const several = weeks.flat().find((d) => d?.day === openDay && d.workouts.length > 1);
  const first = monthOf(workouts.at(-1)?.day ?? today);
  const newest = monthOf(workouts[0]?.day ?? today);
  const last = newest > monthOf(today) ? newest : monthOf(today);
  const go = (to: MonthKey) => {
    setPicked(to);
    setOpenDay(null);
  };

  return (
    <Screen>
      {workouts.length === 0 ? (
        <Card testID="history-none">
          <Text variant="title">No workouts yet</Text>
          <Text tone="muted">
            A workout you finish shows here, on its day. You can also bring in what you logged in another app.
          </Text>
        </Card>
      ) : (
        <Column gap="m">
          <MonthCalendar
            month={month}
            weeks={weeks}
            count={inMonth}
            today={today}
            openDay={several?.day ?? null}
            onPrevious={month > first ? () => go(shiftMonth(month, -1)) : null}
            onNext={month < last ? () => go(shiftMonth(month, 1)) : null}
            onDay={(d) => (d.workouts.length === 1 ? open(d.workouts[0]!) : setOpenDay(d.day === openDay ? null : d.day))}
          />
          {several ? (
            <Column gap="s" testID="history-day-list">
              <Label>{longDay(several.day)}</Label>
              <Column>
                <Hairline />
                {several.workouts.map((s, i) => {
                  const t = sessionTotals(s);
                  return (
                    <ListRow
                      key={s.id}
                      label={s.title}
                      detail={`${t.minutes} min · ${plural(t.workSets, 'set')}`}
                      chevron
                      last={i === several.workouts.length - 1}
                      onPress={() => open(s)}
                      testID={`history-workout-${i}`}
                    />
                  );
                })}
              </Column>
            </Column>
          ) : null}
        </Column>
      )}

      <Column>
        <Hairline />
        <ListRow
          icon={ImportIcon}
          label="Bring in older workouts"
          detail="From a file of another app"
          chevron
          onPress={() => router.push('/lift/import')}
          testID="history-import"
        />
      </Column>

      {lifts.length ? (
        <Column gap="s">
          <Label>Your lifts</Label>
          <Column>
            <Hairline />
            {(allLifts ? lifts : lifts.slice(0, FEW_LIFTS)).map((l) => (
              <ListRow
                key={l.exerciseId ?? l.name}
                label={l.name}
                detail={`${plural(l.times, 'time')} · last ${shortDay(l.last)}`}
                chevron
                onPress={() => openLift(l)}
                testID={`history-lift-${l.exerciseId ?? 'by-name'}`}
              />
            ))}
          </Column>
          {lifts.length > FEW_LIFTS && !allLifts ? (
            <Button
              title={`Show all ${lifts.length} lifts`}
              kind="secondary"
              onPress={() => setAllLifts(true)}
              testID="history-all-lifts"
            />
          ) : null}
        </Column>
      ) : null}
    </Screen>
  );
}
