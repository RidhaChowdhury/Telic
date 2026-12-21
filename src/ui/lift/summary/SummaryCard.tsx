import type { Ref } from 'react';
import { View } from 'react-native';

import { formatSet, inUnit, type SessionPr } from '@/domain/lifting';
import { addsWeight, formatTimeRange, type NextTarget, type SessionTotals } from '@/domain/lifting/summary';
import type { WeightUnit, WorkoutSession } from '@/domain/log';
import { space } from '@/ui/tokens';
import { Card, ChallengeIcon, Column, Hairline, Icon, Row, Text } from '@/ui/kit';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant="value">{value}</Text>
    </View>
  );
}

/** A label on the left and its value on the right. The label wraps; the value keeps its line. */
function Line({ label, value, testID, icon }: { label: string; value: string; testID: string; icon?: boolean }) {
  return (
    <Row gap="s" alignItems="flex-start" testID={testID}>
      {icon ? <Icon icon={ChallengeIcon} small /> : null}
      <Text flex={1} tone={icon ? 'ink' : 'muted'}>
        {label}
      </Text>
      <Text variant="strong" flexShrink={0}>
        {value}
      </Text>
    </Row>
  );
}

/**
 * What the summary says and what Share turns into a picture: no buttons, no
 * settings, no name. It sits on the page colour so the picture is right in
 * dark mode, and is captured at the screen's own pixel density.
 */
export function SummaryCard({
  cardRef,
  session,
  unit,
  totals,
  prs,
  equipmentOf,
  next,
  status,
  kcal,
}: {
  cardRef: Ref<View>;
  session: WorkoutSession;
  unit: WeightUnit;
  totals: SessionTotals;
  prs: readonly SessionPr[];
  /** Equipment of a lift, so bodyweight lifts show "+30 × 8". */
  equipmentOf: (pr: SessionPr) => string | undefined;
  next: NextTarget | null;
  /** The Apple Health line, between the target and the energy as in the mockup. */
  status: string | null;
  kcal: number | null;
}) {
  const range = session.endedAt ? formatTimeRange(new Date(session.startedAt), new Date(session.endedAt)) : '';
  return (
    <Column ref={cardRef as never} collapsable={false} backgroundColor="page" padding="m" style={{ marginHorizontal: -space.m }} testID="summary-card">
      <Card gap="m">
        <Column gap={2}>
          <Text variant="title" role="heading">
            {session.title}
          </Text>
          <Text variant="small" tone="muted">
            {range} · {totals.minutes} min
          </Text>
        </Column>
        <Row gap="m">
          <Figure label="Work sets" value={String(totals.workSets)} />
          <Figure label={`Volume, ${unit}`} value={Math.round(inUnit(totals.volumeKg, unit)).toLocaleString('en-US')} />
          <Figure label="PRs" value={String(prs.length)} />
        </Row>
        {prs.length > 0 || next || status || kcal !== null ? <Hairline /> : null}
        {prs.map((pr) => (
          <Line
            key={pr.name}
            icon
            testID="summary-pr"
            label={pr.name}
            value={`${addsWeight(equipmentOf(pr)) && pr.best.weightKg > 0 ? '+' : ''}${formatSet(pr.best, unit)}`}
          />
        ))}
        {next ? <Line testID="summary-next" label={`Next ${next.name.toLowerCase()}`} value={next.text} /> : null}
        {status ? (
          <Text tone="muted" testID="summary-health">
            {status}
          </Text>
        ) : null}
        {kcal !== null ? <Line testID="summary-energy" label="Energy, estimated" value={`${kcal.toLocaleString('en-US')} kcal`} /> : null}
      </Card>
    </Column>
  );
}
