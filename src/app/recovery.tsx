import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatClock, formatDuration } from '@/domain/dates';
import { GLASS_ML } from '@/domain/log';
import type { ComponentResult } from '@/domain/types';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { checkOn } from '@/state/logStore';
import { useToday } from '@/state/useToday';
import { Button, Card, Label, Meter, MetricRow, ScoreBlock, Screen } from '@/ui/components';
import { space, type, usePalette } from '@/ui/theme';

const signedPct = (x: number) => `${x >= 0 ? '+' : '-'}${Math.abs(Math.round(x * 100))}%`;

function vsBaseline(c: ComponentResult, unit: string): string | undefined {
  if (c.state === 'calibrating') return 'Building baseline';
  if (c.state === 'missing')
    return c.baseline !== null ? `No reading today. Baseline ${Math.round(c.baseline)} ${unit}` : 'No reading';
  if (c.baseline === null || c.deltaPct === null) return undefined;
  return `${signedPct(c.deltaPct)} vs ${Math.round(c.baseline)} ${unit} baseline`;
}


/** The recovery glance: score, why, and two one-tap logs (feel and water). */
export default function Recovery() {
  const p = usePalette();
  const { days } = useHealth();
  const { state, putCheck } = useLog();
  const [now] = useState(() => new Date());
  const view = useToday('recovery', now);
  const check = checkOn(state, view.today);
  const water = check?.waterMl ?? 0;
  const target = view.profile.waterTargetMl;

  // Opening this screen counts as having seen recovery today, so the
  // morning second card moves on to food.
  useEffect(() => {
    if (!check?.viewedAt) putCheck({ viewedAt: new Date().toISOString() });
  }, [check?.viewedAt, putCheck]);

  const result = view.result;
  const today = view.metrics;
  const yesterday = days[days.length - 2];

  return (
    <Screen>
      {result ? <ScoreBlock result={result} /> : <Text style={[type.body, { color: p.muted }]}>No recovery score yet today.</Text>}

      {result && today && (
        <View style={{ gap: space.s }}>
          <Label>Why</Label>
          <Card>
            <MetricRow
              label="HRV (overnight)"
              value={result.components.hrv.value !== null ? `${Math.round(result.components.hrv.value)} ms` : '--'}
              detail={vsBaseline(result.components.hrv, 'ms')}
            />
            <MetricRow
              label="Resting heart rate"
              value={result.components.restingHr.value !== null ? `${Math.round(result.components.restingHr.value)} bpm` : '--'}
              detail={
                [vsBaseline(result.components.restingHr, 'bpm'), today.restingHrCarried ? "yesterday's value" : null]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
            />
            <MetricRow
              label="Sleep"
              value={today.sleep ? formatDuration(today.sleep.asleepMin) : '--'}
              detail={
                today.sleep
                  ? `${formatClock(today.sleep.start)}-${formatClock(today.sleep.end)} · target ${formatDuration(result.components.sleep.baseline ?? 0)}`
                  : 'No sleep recorded last night'
              }
              last
            />
          </Card>
        </View>
      )}

      <View style={{ gap: space.s }}>
        <Label>How do you feel?</Label>
        <Card>
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityLabel={`Feel ${n} of 5`}
                onPress={() => putCheck({ feel: n })}
                style={({ pressed }) => ({
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: check?.feel === n ? p.ink : p.hairline,
                  alignItems: 'center',
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text style={[type.bodyStrong, { color: p.ink }]}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[type.small, { color: p.muted }]}>1 rough, 5 great.</Text>
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Water</Label>
        <Card>
          <Text style={[type.bodyStrong, { color: p.ink }]}>
            {(water / 1000).toFixed(2)} of {(target / 1000).toFixed(1)} L
          </Text>
          <Meter value={water} max={target} />
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <View style={{ flex: 1 }}>
              <Button title={`+ ${GLASS_ML} ml`} onPress={() => putCheck({ waterMl: water + GLASS_ML })} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Undo" kind="secondary" onPress={() => putCheck({ waterMl: Math.max(0, water - GLASS_ML) })} />
            </View>
          </View>
        </Card>
      </View>

      {yesterday && (
        <View style={{ gap: space.s }}>
          <Label>Yesterday</Label>
          <Card>
            <MetricRow label="Steps" value={yesterday.steps != null ? yesterday.steps.toLocaleString('en-US') : '--'} />
            <MetricRow
              label="Workouts"
              value={yesterday.workoutMin > 0 ? `${Math.round(yesterday.workoutMin)} min` : 'None'}
              detail={yesterday.workouts.map((w) => `${w.activity} ${Math.round(w.durationMin)} min`).join(', ') || undefined}
              last
            />
          </Card>
        </View>
      )}
    </Screen>
  );
}
