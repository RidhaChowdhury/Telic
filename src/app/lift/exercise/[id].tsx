import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, useWindowDimensions, View } from 'react-native';

import { findExercise, libraryExercise, PICTURE_CREDIT } from '@/data/exercises/library';
import { matchLibrary } from '@/data/exercises/match';
import { mainMuscles } from '@/data/exercises/search';
import { startOfDay } from '@/domain/dates';
import { exerciseHistory, formatSet, formatSets, formatWeight, inUnit } from '@/domain/lifting';
import { useLog } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { Card, ChevronDown, ChevronRight, Column, Hairline, Icon, Label, ListRow, Row, Text } from '@/ui/kit';
import { ExercisePicture } from '@/ui/lift/ExercisePicture';
import { seriesFor, shortDate, type Metric } from '@/ui/lift/history/chartMath';
import { LineChart } from '@/ui/lift/history/LineChart';
import { MetricTabs } from '@/ui/lift/history/MetricTabs';
import { PrBadge } from '@/ui/lift/history/PrBadge';
import { size, space } from '@/ui/tokens';

const dateLabel = (day: string) => startOfDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Column flexGrow={1} flexBasis={size.tap * 2} gap={2} aria-label={`${label} ${value}`}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant="value">{value}</Text>
    </Column>
  );
}

/** The number this screen is about, with what it is and how it has grown since the first session. */
function Headline({ label, value, change }: { label: string; value: string; change: string | null }) {
  return (
    <Column aria-label={`${label} ${value}`}>
      <Text variant="meta">{label}</Text>
      <Text variant="tileValue">{value}</Text>
      {change ? <Text variant="meta">{change}</Text> : null}
    </Column>
  );
}

function HowTo({ steps }: { steps: readonly string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable
        testID="history-howto"
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="How to do it"
        style={{ minHeight: size.tap, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Text variant="strong">How to do it</Text>
        <Icon icon={open ? ChevronDown : ChevronRight} color="muted" small />
      </Pressable>
      {open
        ? steps.map((s, i) => (
            <Row key={s} gap="s">
              <Text tone="muted">{i + 1}.</Text>
              <Text flex={1}>{s}</Text>
            </Row>
          ))
        : null}
    </Card>
  );
}

export default function ExerciseHistory() {
  const { id, name: nameParam } = useLocalSearchParams<{ id: string; name?: string }>();
  const { state } = useLog();
  const unit = state.profile.weightUnit;
  const { width } = useWindowDimensions();
  const [metric, setMetric] = useState<Metric>('e1rm');

  // An old lift has no id yet: its history is found by name, and the library may still know its picture.
  const byName = id === 'by-name';
  const exercise = byName ? null : findExercise(id, state.customExercises);
  const library = exercise ? libraryExercise(exercise.id) : byName && nameParam ? matchLibrary(nameParam) : null;
  const name = exercise?.name ?? (byName ? nameParam : undefined) ?? '';
  const pictureId = exercise?.id ?? library?.id;

  // The React Compiler memoizes these.
  const rows = name ? exerciseHistory(state.sessions, byName ? { name } : { exerciseId: id, name }) : [];
  const series = seriesFor(rows, metric, unit);

  if (!name) {
    return (
      <Screen>
        <Text>Exercise not found.</Text>
      </Screen>
    );
  }

  const bestRow = rows.reduce<(typeof rows)[number] | null>((b, r) => (r.best && (!b || r.e1rmKg > b.e1rmKg) ? r : b), null);
  const top = (pick: (r: (typeof rows)[number]) => number) => Math.max(0, ...rows.map(pick));
  const weight = (kg: number, round?: boolean) => (kg > 0 ? `${round ? Math.round(inUnit(kg, unit)) : formatWeight(kg, unit)} ${unit}` : '–');
  const e1rm = seriesFor(rows, 'e1rm', unit);
  const gain = e1rm.length > 1 ? Math.round(Math.max(...e1rm.map((q) => q.v))) - Math.round(e1rm[0]!.v) : 0;
  const change = gain > 0 ? `Up ${gain} ${unit} since ${shortDate(e1rm[0]!.t)}` : null;
  const picture = Math.min(width - space.m * 2, size.tap * 5);
  const muscles = exercise ? mainMuscles(exercise) : library ? mainMuscles(library) : '';

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <Column alignItems="center" gap="s">
        <ExercisePicture exerciseId={pictureId} size={picture} animate />
        {muscles ? (
          <Text tone="muted" testID="history-muscles">
            {muscles}
          </Text>
        ) : null}
      </Column>

      {rows.length === 0 ? (
        <Card>
          <Text testID="history-empty">No sets logged yet.</Text>
        </Card>
      ) : (
        <>
          <Column gap="gap">
            <Headline label="Best e1RM" value={weight(top((r) => r.e1rmKg), true)} change={change} />
            <Hairline />
            <Row flexWrap="wrap" gap="m">
              <Figure label="Heaviest" value={weight(top((r) => r.heaviestKg))} />
              <Figure label="Best set" value={bestRow?.best ? formatSet(bestRow.best, unit) : '–'} />
            </Row>
          </Column>

          <Column gap="m">
            <MetricTabs value={metric} onChange={setMetric} />
            <LineChart series={series} metric={metric} unit={unit} />
          </Column>

          <Column gap="s">
            <Label>Sessions</Label>
            <Column borderTopWidth={1} borderTopColor="hairline">
              {rows.map((r, i) => (
                <View key={r.sessionId} testID={`history-row-${i}`}>
                  <ListRow label={dateLabel(r.day)} detail={formatSets(r.sets, unit)} trailing={r.prs.length ? <PrBadge /> : undefined} last={i === rows.length - 1} />
                </View>
              ))}
            </Column>
          </Column>
        </>
      )}

      {library && library.instructions.length ? <HowTo steps={library.instructions} /> : null}
      {library ? (
        <Pressable onPress={() => void Linking.openURL(PICTURE_CREDIT.url)} accessibilityRole="link" accessibilityLabel={PICTURE_CREDIT.text} style={{ minHeight: size.tap, justifyContent: 'center' }}>
          <Text variant="small" tone="muted">
            {PICTURE_CREDIT.text}
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}
