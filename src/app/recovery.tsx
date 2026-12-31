import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { formatClock, formatDuration } from '@/domain/dates';
import type { ComponentResult } from '@/domain/types';
import { useHealth } from '@/state/HealthContext';
import { useLog, useLogActions } from '@/state/LogContext';
import { checkOn } from '@/state/training';
import { useToday } from '@/state/useToday';
import { useWater } from '@/state/useWater';
import { Meter, ScoreBlock, Screen } from '@/ui/components';
import { Button, Card, Column, Label, ListRow, Row, Section, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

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
  const { days } = useHealth();
  const checks = useLog((s) => s.log.checks);
  const { putCheck } = useLogActions();
  const [now] = useState(() => new Date());
  const view = useToday('recovery', now);
  const check = checkOn({ checks }, view.today);
  const water = useWater();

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
      {result ? <ScoreBlock result={result} /> : <Text tone="muted">No recovery score yet today.</Text>}

      {result && today && (
        <Section>
          <Label>Why</Label>
          <Column>
            <ListRow
              label="HRV (overnight)"
              trailing={
                <Text variant="value">
                  {result.components.hrv.value !== null ? `${Math.round(result.components.hrv.value)} ms` : '--'}
                </Text>
              }
              detail={vsBaseline(result.components.hrv, 'ms')}
            />
            <ListRow
              label="Resting heart rate"
              trailing={
                <Text variant="value">
                  {result.components.restingHr.value !== null ? `${Math.round(result.components.restingHr.value)} bpm` : '--'}
                </Text>
              }
              detail={
                [vsBaseline(result.components.restingHr, 'bpm'), today.restingHrCarried ? "yesterday's value" : null]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
            />
            <ListRow
              label="Sleep"
              trailing={<Text variant="value">{today.sleep ? formatDuration(today.sleep.asleepMin) : '--'}</Text>}
              detail={
                today.sleep
                  ? `${formatClock(today.sleep.start)}-${formatClock(today.sleep.end)} · target ${formatDuration(result.components.sleep.baseline ?? 0)}`
                  : 'No sleep recorded last night'
              }
              last
            />
          </Column>
        </Section>
      )}

      <Section>
        <Label>How do you feel?</Label>
        <Card>
          <Row gap="xs">
            {[1, 2, 3, 4, 5].map((n) => {
              const on = check?.feel === n;
              return (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={`Feel ${n} of 5`}
                  onPress={() => putCheck({ feel: n })}
                  style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}
                >
                  <Column
                    minHeight={size.tap}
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
          <Text variant="small" tone="muted">
            1 rough, 5 great.
          </Text>
        </Card>
      </Section>

      <Section>
        <Label>Water</Label>
        <Card>
          <Text variant="value" testID="recovery-water">
            {water.ready ? water.progress : '--'}
          </Text>
          <Meter value={water.share} max={1} />
          <Row gap="s">
            <Column flex={1}>
              <Button compact title="Add water" onPress={() => router.push('/add/water')} testID="recovery-add-water" />
            </Column>
            {water.last ? (
              <Column flex={1}>
                <Button title={`Undo ${water.last.amount}`} kind="quiet" onPress={water.undo} testID="recovery-water-undo" />
              </Column>
            ) : null}
          </Row>
        </Card>
      </Section>

      {yesterday && (
        <Section>
          <Label>Yesterday</Label>
          <Column>
            <ListRow
              label="Steps"
              trailing={<Text variant="value">{yesterday.steps != null ? yesterday.steps.toLocaleString('en-US') : '--'}</Text>}
            />
            <ListRow
              label="Workouts"
              trailing={
                <Text variant="value">{yesterday.workoutMin > 0 ? `${Math.round(yesterday.workoutMin)} min` : 'None'}</Text>
              }
              detail={yesterday.workouts.map((w) => `${w.activity} ${Math.round(w.durationMin)} min`).join(', ') || undefined}
              last
            />
          </Column>
        </Section>
      )}
    </Screen>
  );
}
