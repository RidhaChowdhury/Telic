import type { Ref } from 'react';
import { View } from 'react-native';

import { shortDay } from '@/domain/dates';
import { formatSet, inUnit, type SessionPr } from '@/domain/lifting';
import { addsWeight, formatTimeRange, type NextTarget, type SessionTotals } from '@/domain/lifting/summary';
import type { WeightUnit, WorkoutSession } from '@/domain/log';
import { Card, ChallengeIcon, Column, Icon, Row, StatTile, Text } from '@/ui/kit';
import { size, space } from '@/ui/tokens';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row' }} accessible accessibilityLabel={`${label}, ${value}`}>
      <StatTile label={label} value={value} />
    </View>
  );
}

/** A hairline row: a label on the left and its value on the right. The label wraps; the value keeps its line. */
function Line({ label, value, testID, icon }: { label: string; value: string; testID: string; icon?: boolean }) {
  return (
    <Row
      gap="s"
      alignItems="center"
      minHeight={size.row}
      paddingVertical="s"
      borderTopWidth={1}
      borderTopColor="hairline"
      testID={testID}
    >
      {icon ? <Icon icon={ChallengeIcon} small /> : null}
      <Text variant={icon ? 'strong' : 'body'} flex={1} tone={icon ? 'ink' : 'muted'}>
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
  const when = [shortDay(session.day), range, `${totals.minutes} min`].filter(Boolean).join(' · ');
  return (
    <Column
      ref={cardRef as never}
      collapsable={false}
      backgroundColor="page"
      padding="m"
      style={{ marginHorizontal: -space.m }}
      testID="summary-card"
    >
      <Column gap="m">
        <Column gap="hair" accessible role="heading" aria-label={`${session.title}, ${when}`}>
          <Text variant="largeTitle">{session.title}</Text>
          <Text variant="small" tone="muted">
            {when}
          </Text>
        </Column>
        <Column gap="gap">
          <Row>
            <Figure label={`Volume, ${unit}`} value={Math.round(inUnit(totals.volumeKg, unit)).toLocaleString('en-US')} />
          </Row>
          <Row gap="gap">
            <Figure label="Work sets" value={String(totals.workSets)} />
            <Figure label="PRs" value={String(prs.length)} />
          </Row>
        </Column>
        {prs.length > 0 ? (
          <Column>
            {prs.map((pr) => (
              <Line
                key={pr.name}
                icon
                testID="summary-pr"
                label={pr.name}
                value={`${addsWeight(equipmentOf(pr)) && pr.best.weightKg > 0 ? '+' : ''}${formatSet(pr.best, unit)}`}
              />
            ))}
          </Column>
        ) : null}
        {next ? (
          <Card>
            <Column gap="xs" testID="summary-next">
              <Text variant="label">{`Next ${next.name.toLowerCase()}`}</Text>
              <Text variant="value">{next.text}</Text>
            </Column>
          </Card>
        ) : null}
        {status || kcal !== null ? (
          <Column>
            {status ? (
              <Row minHeight={size.tap} alignItems="center" borderTopWidth={1} borderTopColor="hairline">
                <Text flex={1} tone="muted" testID="summary-health">
                  {status}
                </Text>
              </Row>
            ) : null}
            {kcal !== null ? (
              <Line testID="summary-energy" label="Energy, estimated" value={`${kcal.toLocaleString('en-US')} kcal`} />
            ) : null}
          </Column>
        ) : null}
      </Column>
    </Column>
  );
}
