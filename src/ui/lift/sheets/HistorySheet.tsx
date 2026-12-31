import { startOfDay } from '@/domain/dates';
import { formatSets, type HistoryRow } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';
import { Button, Column, Row, Sheet, Text } from '@/ui/kit';
import { size } from '@/ui/theme';

const date = (day: string) => startOfDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The last three times, without leaving the workout. The whole history is one tap further. */
export function HistorySheet({
  name,
  rows,
  unit,
  onClose,
  onAll,
}: {
  name: string;
  rows: readonly HistoryRow[];
  unit: WeightUnit;
  onClose: () => void;
  onAll: () => void;
}) {
  return (
    <Sheet
      title="Last times"
      detail={name}
      onClose={onClose}
      testID="sheet-history"
      footer={<Button title="Full history" kind="secondary" onPress={onAll} testID="history-all" />}
    >
      {rows.length === 0 ? <Text tone="muted">You have not done this lift yet.</Text> : null}
      {rows.slice(0, 3).map((r, i) => (
        <Row
          key={r.sessionId}
          minHeight={size.row}
          alignItems="center"
          flexWrap="wrap"
          columnGap="m"
          paddingVertical="s"
          borderTopWidth={i ? 1 : 0}
          borderTopColor="hairline"
        >
          <Column minWidth={size.tap + size.rowKey / 2}>
            <Text variant="meta">{date(r.day)}</Text>
          </Column>
          <Text variant="strong" flexShrink={1}>
            {formatSets(r.sets, unit)}
          </Text>
        </Row>
      ))}
    </Sheet>
  );
}
