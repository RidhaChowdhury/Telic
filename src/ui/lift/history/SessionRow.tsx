import { Pressable } from 'react-native';

import { shortDay } from '@/domain/dates';
import { formatSets, type HistoryRow } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';
import { ChevronRight, Column, Icon, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

import { PrBadge } from './PrBadge';

/** One time a lift was done. Opens that workout. The badge stands beside the button, so it stays a thing of its own. */
export function SessionRow({
  row,
  unit,
  last,
  onPress,
}: {
  row: HistoryRow;
  unit: WeightUnit;
  last: boolean;
  onPress: () => void;
}) {
  const day = shortDay(row.day);
  const sets = formatSets(row.sets, unit);
  return (
    <Row alignItems="center" gap="s" borderBottomWidth={last ? 0 : 1} borderBottomColor="hairline">
      <Column flex={1}>
        <Pressable
          onPress={onPress}
          testID={`history-row-${row.sessionId}`}
          accessibilityRole="button"
          accessibilityLabel={[day, sets, row.prs.length ? 'Record' : ''].filter(Boolean).join('. ')}
          accessibilityHint="Opens the workout"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Column minHeight={size.rowTall} justifyContent="center" gap="hair" paddingVertical="s">
            <Text variant="rowTitle">{day}</Text>
            <Text variant="small" tone="muted">
              {sets}
            </Text>
          </Column>
        </Pressable>
      </Column>
      {row.prs.length ? <PrBadge /> : null}
      <Icon icon={ChevronRight} color="muted" small />
    </Row>
  );
}
