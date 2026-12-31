import { daysWithoutTelicSessions } from '@/domain/health/oneSession';
import { median } from '@/domain/baseline';
import { formatDuration } from '@/domain/dates';
import { BANDS } from '@/domain/score';
import { TREND_DAYS, trendChange } from '@/domain/trendChange';
import { sessionMinutes } from '@/domain/workout';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { eatenOn } from '@/state/useToday';
import { BarChart } from '@/ui/BarChart';
import { Screen } from '@/ui/components';
import { Card, Column, Label, PageTitle, Text } from '@/ui/kit';

const WINDOW = 28;

const amount = (n: number, unit: string) => `${n.toLocaleString('en-US')} ${unit}`;
/** Under an hour "12 min", otherwise "1 h 5 min". */
const hoursAndMinutes = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${n % 60} min`);

/** One line for a comparison from the domain; nothing when there was not enough to compare. */
function changeLine(diff: number | null, measure: 'median' | 'total', format: (n: number) => string, fullDays = false) {
  if (diff === null) return undefined;
  const n = Math.round(diff);
  const moved = n === 0 ? 'level with' : `${n > 0 ? 'up' : 'down'} ${format(Math.abs(n))} on`;
  return `Last ${TREND_DAYS} ${fullDays ? 'full days' : 'days'}: ${measure} ${moved} the ${TREND_DAYS} before.`;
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
  const sessions = useLog((s) => s.log.sessions);
  const foodLog = useLog((s) => s.log.food);
  // A Telic workout and its Apple Health copy count once, as on Today.
  const history = daysWithoutTelicSessions(days, sessions);
  const d = history.slice(-WINDOW);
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
  const allFood = history.map((x) => {
    const e = eatenOn({ food: foodLog }, extras, x.day);
    return { day: x.day, value: e.source === 'none' ? null : e.kcal };
  });
  const food = allFood.slice(-WINDOW);
  const foodVals = food.flatMap((x) => (x.value !== null ? [x.value] : []));
  const allTraining = history.map((x) => ({
    day: x.day,
    value:
      x.workoutMin + sessions.filter((s) => s.day === x.day && s.endedAt).reduce((a, s) => a + sessionMinutes(s, new Date()), 0),
  }));
  const training = allTraining.slice(-WINDOW);
  const trained = training.some((x) => x.value > 0);

  // The history ends today. Comparisons reach past the chart's window for complete spans.
  const today = d[d.length - 1]!.day;
  const median14 = (points: { day: string; value: number | null }[]) => trendChange(points, { today, mode: 'median' });
  const recoveryChange = changeLine(median14(results.map((x) => ({ day: x.day, value: x.score }))), 'median', (n) =>
    amount(n, n === 1 ? 'point' : 'points'),
  );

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
            summary={[
              `${scored.length ? `Median ${Math.round(median(scored))}. ` : ''}${r.filter((x) => x.band === 'recover').length} recover days, ${r.filter((x) => x.band === 'push').length} push days.`,
              recoveryChange,
            ]
              .filter(Boolean)
              .join('\n')}
            lead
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
            summary={changeLine(median14(history.map((x) => ({ day: x.day, value: x.hrv }))), 'median', (n) => amount(n, 'ms'))}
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
            summary={changeLine(median14(history.map((x) => ({ day: x.day, value: x.restingHr }))), 'median', (n) =>
              amount(n, 'bpm'),
            )}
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
            summary={changeLine(
              median14(history.map((x) => ({ day: x.day, value: x.sleep ? x.sleep.asleepMin : null }))),
              'median',
              hoursAndMinutes,
            )}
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
            summary={changeLine(trendChange(allTraining, { today, mode: 'total' }), 'total', (n) => amount(n, 'min'), true)}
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
            summary={changeLine(
              trendChange(allFood, { today, mode: 'median', excludeToday: true }),
              'median',
              (n) => amount(n, 'kcal'),
              true,
            )}
            empty="Log food to see it here."
          />
        </Card>
      </Column>
    </Screen>
  );
}
