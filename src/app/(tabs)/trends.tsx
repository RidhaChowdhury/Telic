import { daysWithoutOwnWorkouts } from '@/domain/lifting/summary';
import { median } from '@/domain/baseline';
import { formatDuration } from '@/domain/dates';
import { BANDS } from '@/domain/score';
import { sessionMinutes } from '@/domain/workout';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { eatenOn } from '@/state/useToday';
import { BarChart } from '@/ui/BarChart';
import { Screen } from '@/ui/components';
import { Card, Column, Label, PageTitle, Text } from '@/ui/kit';

const WINDOW = 28;
const RECENT = WINDOW / 2;

const difference = (now: number, before: number, unit: string) => {
  const d = Math.round(now - before);
  if (d === 0) return `Last ${RECENT} days: level with the days before.`;
  return `Last ${RECENT} days: ${d > 0 ? 'up' : 'down'} ${Math.abs(d).toLocaleString('en-US')} ${unit} on the days before.`;
};

/** Median of the recent half against the days before it. Says nothing on thin data. */
function change(values: readonly (number | null)[], unit: string): string | undefined {
  const known = (xs: readonly (number | null)[]) => xs.flatMap((x) => (x === null ? [] : [x]));
  const before = known(values.slice(0, -RECENT));
  const recent = known(values.slice(-RECENT));
  if (before.length < 3 || recent.length < 3) return undefined;
  return difference(median(recent), median(before), unit);
}

/** Pads the low end so small daily changes stay visible without exaggerating them. */
function range(values: number[], floorPad: number): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return { min: Math.max(0, Math.floor(lo - floorPad)), max: Math.ceil(hi + floorPad / 2) };
}

export default function Trends() {
  const { days, results, settings, refresh, status, extras } = useHealth();
  const { state } = useLog();
  // A Telic workout and its Apple Health copy count once, as on Today.
  const d = daysWithoutOwnWorkouts(days, state.sessions).slice(-WINDOW);
  const r = results.slice(-WINDOW);

  if (d.length === 0) {
    return (
      <Screen>
        <Text tone="muted">No data yet.</Text>
      </Screen>
    );
  }

  const hrvVals = d.flatMap((x) => (x.hrv ? [x.hrv] : []));
  const rhrVals = d.flatMap((x) => (x.restingHr ? [x.restingHr] : []));
  const scored = r.flatMap((x) => (x.score !== null ? [x.score] : []));
  const food = d.map((x) => {
    const e = eatenOn(state, extras, x.day);
    return { day: x.day, value: e.source === 'none' ? null : e.kcal };
  });
  const foodVals = food.flatMap((x) => (x.value !== null ? [x.value] : []));
  const training = d.map((x) => ({
    day: x.day,
    value:
      x.workoutMin +
      state.sessions.filter((s) => s.day === x.day && s.endedAt).reduce((a, s) => a + sessionMinutes(s), 0),
  }));
  const trained = training.some((x) => x.value > 0);
  // Totals only compare when both halves are whole.
  const total = (xs: typeof training) => xs.reduce((a, x) => a + x.value, 0);
  const trainingChange =
    training.length === WINDOW
      ? difference(total(training.slice(-RECENT)), total(training.slice(0, -RECENT)), 'min')
      : undefined;

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading'}>
      <Column gap="xs">
        <PageTitle title={`Last ${WINDOW} days`} />
        <Text variant="small" tone="muted">
          Tap a bar to read that day.
        </Text>
      </Column>

      <Column gap="gap">
        <Card>
          <Label>Recovery</Label>
          <BarChart
            data={r.map((x) => ({ day: x.day, value: x.score }))}
            min={0}
            max={100}
            format={(v) => String(Math.round(v))}
            references={[
              { value: BANDS.push, label: `Push ${BANDS.push}` },
              { value: BANDS.maintain, label: `Maintain ${BANDS.maintain}` },
            ]}
            accessibilityLabel={`Recovery scores, last ${WINDOW} days. Median ${scored.length ? Math.round(median(scored)) : 'none'}.`}
            summary={`${scored.length ? `Median ${Math.round(median(scored))}. ` : ''}${r.filter((x) => x.band === 'recover').length} recover days, ${r.filter((x) => x.band === 'push').length} push days.`}
            empty="Scores appear here once Apple Health has a night of your data."
          />
        </Card>

        <Card>
          <Label>HRV, overnight</Label>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.hrv }))}
            {...range(hrvVals, 10)}
            format={(v) => `${Math.round(v)} ms`}
            references={hrvVals.length ? [{ value: median(hrvVals), label: `Med. ${Math.round(median(hrvVals))}` }] : []}
            accessibilityLabel="Overnight heart rate variability by day"
            summary={change(d.map((x) => x.hrv), 'ms')}
            empty="Appears after a night with a watch that records HRV."
          />
        </Card>

        <Card>
          <Label>Resting heart rate</Label>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.restingHr }))}
            {...range(rhrVals, 5)}
            format={(v) => `${Math.round(v)} bpm`}
            references={rhrVals.length ? [{ value: median(rhrVals), label: `Med. ${Math.round(median(rhrVals))}` }] : []}
            accessibilityLabel="Resting heart rate by day"
            summary={change(d.map((x) => x.restingHr), 'bpm')}
            empty="Appears once Apple Health records it from your watch."
          />
        </Card>

        <Card>
          <Label>Sleep</Label>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.sleep ? x.sleep.asleepMin : null }))}
            min={0}
            max={Math.max(settings.sleepNeedMin + 90, ...d.map((x) => x.sleep?.asleepMin ?? 0))}
            format={formatDuration}
            references={[{ value: settings.sleepNeedMin, label: `Target ${Math.round(settings.sleepNeedMin / 6) / 10}h` }]}
            accessibilityLabel="Hours asleep by night"
            summary={change(d.map((x) => (x.sleep ? x.sleep.asleepMin : null)), 'min')}
            empty="Each night appears here once your sleep is recorded."
          />
        </Card>

        <Card>
          <Label>Training</Label>
          <BarChart
            data={trained ? training : []}
            min={0}
            max={Math.max(60, ...training.map((x) => x.value))}
            format={(v) => `${Math.round(v)} min`}
            accessibilityLabel="Training minutes by day, Apple Health workouts and Telic sessions"
            summary={trainingChange}
            empty="Minutes appear after you finish a session or record a workout."
          />
        </Card>

        <Card>
          <Label>Food</Label>
          <BarChart
            data={food}
            min={0}
            max={Math.max(2500, ...foodVals)}
            format={(v) => `${Math.round(v).toLocaleString('en-US')} kcal`}
            references={foodVals.length ? [{ value: median(foodVals), label: `Med. ${Math.round(median(foodVals))}` }] : []}
            accessibilityLabel="Calories logged by day"
            summary={change(food.map((x) => x.value), 'kcal')}
            empty="Log food to see it here."
          />
        </Card>
      </Column>
    </Screen>
  );
}
