import { Text, View } from 'react-native';

import { daysWithoutOwnWorkouts } from '@/domain/lifting/summary';
import { median } from '@/domain/baseline';
import { formatDuration } from '@/domain/dates';
import { BANDS } from '@/domain/score';
import { sessionMinutes } from '@/domain/workout';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { eatenOn } from '@/state/useToday';
import { BarChart } from '@/ui/BarChart';
import { Card, Label, Screen } from '@/ui/components';
import { space, type, usePalette } from '@/ui/theme';

const WINDOW = 28;

/** Pads the low end so small daily changes stay visible without exaggerating them. */
function range(values: number[], floorPad: number): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return { min: Math.max(0, Math.floor(lo - floorPad)), max: Math.ceil(hi + floorPad / 2) };
}

export default function Trends() {
  const p = usePalette();
  const { days, results, settings, refresh, status, extras } = useHealth();
  const { state } = useLog();
  // A Telic workout and its Apple Health copy count once, as on Today.
  const d = daysWithoutOwnWorkouts(days, state.sessions).slice(-WINDOW);
  const r = results.slice(-WINDOW);

  if (d.length === 0) {
    return (
      <Screen>
        <Text style={[type.body, { color: p.muted }]}>No data yet.</Text>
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

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading'}>
      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: p.ink }]}>Last {WINDOW} days</Text>
        <Text style={[type.small, { color: p.muted }]}>Tap a bar to read that day.</Text>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Recovery</Label>
        <Card>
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
          />
          <Text style={[type.small, { color: p.muted }]}>
            {scored.length ? `Median ${Math.round(median(scored))}. ` : ''}
            {r.filter((x) => x.band === 'recover').length} recover days, {r.filter((x) => x.band === 'push').length} push days.
          </Text>
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>HRV, overnight</Label>
        <Card>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.hrv }))}
            {...range(hrvVals, 10)}
            format={(v) => `${Math.round(v)} ms`}
            references={hrvVals.length ? [{ value: median(hrvVals), label: `Med. ${Math.round(median(hrvVals))}` }] : []}
            accessibilityLabel="Overnight heart rate variability by day"
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Resting heart rate</Label>
        <Card>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.restingHr }))}
            {...range(rhrVals, 5)}
            format={(v) => `${Math.round(v)} bpm`}
            references={rhrVals.length ? [{ value: median(rhrVals), label: `Med. ${Math.round(median(rhrVals))}` }] : []}
            accessibilityLabel="Resting heart rate by day"
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Sleep</Label>
        <Card>
          <BarChart
            data={d.map((x) => ({ day: x.day, value: x.sleep ? x.sleep.asleepMin : null }))}
            min={0}
            max={Math.max(settings.sleepNeedMin + 90, ...d.map((x) => x.sleep?.asleepMin ?? 0))}
            format={formatDuration}
            references={[{ value: settings.sleepNeedMin, label: `Target ${Math.round(settings.sleepNeedMin / 6) / 10}h` }]}
            accessibilityLabel="Hours asleep by night"
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Training</Label>
        <Card>
          <BarChart
            data={training}
            min={0}
            max={Math.max(60, ...training.map((x) => x.value))}
            format={(v) => `${Math.round(v)} min`}
            accessibilityLabel="Training minutes by day, Apple Health workouts and Telic sessions"
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Food</Label>
        <Card>
          <BarChart
            data={food}
            min={0}
            max={Math.max(2500, ...foodVals)}
            format={(v) => `${Math.round(v).toLocaleString('en-US')} kcal`}
            references={foodVals.length ? [{ value: median(foodVals), label: `Med. ${Math.round(median(foodVals))}` }] : []}
            accessibilityLabel="Calories logged by day"
          />
          {foodVals.length === 0 && <Text style={[type.small, { color: p.muted }]}>Log food to see it here.</Text>}
        </Card>
      </View>
    </Screen>
  );
}
