import { router } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';

import { formatClock, formatDuration, startOfDay } from '@/domain/dates';
import type { ComponentResult } from '@/domain/types';
import { useHealth } from '@/state/HealthContext';
import { Button, Card, DirectiveCard, Label, MetricRow, ScoreBlock, Screen } from '@/ui/components';
import { space, type, usePalette } from '@/ui/theme';

const signedPct = (x: number) => `${x >= 0 ? '+' : '-'}${Math.abs(Math.round(x * 100))}%`;

function vsBaseline(c: ComponentResult, unit: string): string | undefined {
  if (c.state === 'calibrating') return 'Building baseline';
  if (c.state === 'missing')
    return c.baseline !== null ? `No reading today. Baseline ${Math.round(c.baseline)} ${unit}` : 'No reading';
  if (c.baseline === null || c.deltaPct === null) return undefined;
  return `${signedPct(c.deltaPct)} vs ${Math.round(c.baseline)} ${unit} baseline`;
}

export default function Today() {
  const p = usePalette();
  const { status, error, days, results, directive, refresh, sources } = useHealth();
  const today = days[days.length - 1];
  const result = results[results.length - 1];
  const yesterday = days[days.length - 2];

  if (status === 'idle' || (status === 'loading' && !result)) {
    return (
      <Screen>
        <ActivityIndicator color={p.muted} style={{ marginTop: 120 }} />
      </Screen>
    );
  }

  if (status === 'unavailable' || status === 'error' || !today || !result || !directive) {
    return (
      <Screen onRefresh={refresh}>
        <Text style={[type.title, { color: p.ink }]}>
          {status === 'error' ? 'Could not read health data.' : 'No health data source.'}
        </Text>
        <Text style={[type.body, { color: p.muted }]}>
          {status === 'error'
            ? error
            : 'Apple Health is not available on this device. Turn on demo data in Settings to look around.'}
        </Text>
        <Button title="Open Settings" onPress={() => router.push('/settings')} kind="secondary" />
      </Screen>
    );
  }

  const { hrv, restingHr, sleep } = result.components;
  const night = today.sleep;
  const dateLabel = startOfDay(today.day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <Screen onRefresh={refresh} refreshing={status === 'loading'}>
      <View style={{ gap: space.xs }}>
        <Text style={[type.small, { color: p.muted }]}>{dateLabel}</Text>
        {sources[0]?.id === 'demo' && <Text style={[type.small, { color: p.muted }]}>Showing demo data</Text>}
      </View>

      <ScoreBlock result={result} />
      <DirectiveCard directive={directive} />

      <View style={{ gap: space.s }}>
        <Label>Inputs</Label>
        <Card>
          <MetricRow
            label="HRV (overnight)"
            value={hrv.value !== null ? `${Math.round(hrv.value)} ms` : '--'}
            detail={vsBaseline(hrv, 'ms')}
          />
          <MetricRow
            label="Resting heart rate"
            value={restingHr.value !== null ? `${Math.round(restingHr.value)} bpm` : '--'}
            detail={
              [vsBaseline(restingHr, 'bpm'), today.restingHrCarried ? "yesterday's value" : null].filter(Boolean).join(' · ') ||
              undefined
            }
          />
          <MetricRow
            label="Sleep"
            value={night ? formatDuration(night.asleepMin) : '--'}
            detail={
              night
                ? `${formatClock(night.start)}-${formatClock(night.end)} · target ${formatDuration(sleep.baseline ?? 0)}${night.deepMin > 0 ? ` · deep ${formatDuration(night.deepMin)}, REM ${formatDuration(night.remMin)}` : ''}`
                : 'No sleep recorded last night'
            }
            last
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Yesterday</Label>
        <Card>
          <MetricRow label="Steps" value={yesterday?.steps != null ? yesterday.steps.toLocaleString('en-US') : '--'} />
          <MetricRow
            label="Workouts"
            value={yesterday && yesterday.workoutMin > 0 ? `${Math.round(yesterday.workoutMin)} min` : 'None'}
            detail={yesterday?.workouts.map((w) => `${w.activity} ${Math.round(w.durationMin)} min`).join(', ') || undefined}
            last
          />
        </Card>
      </View>
    </Screen>
  );
}
