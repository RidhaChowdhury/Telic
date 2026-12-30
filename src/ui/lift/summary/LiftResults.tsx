import type { LiftResult } from '@/domain/lifting/summary';
import { Column, Row, Text } from '@/ui/kit';
import { size } from '@/ui/theme';

/** Each lift that was done: the sets, how it compares with last time, and what next time asks for. */
export function LiftResults({ results }: { results: readonly LiftResult[] }) {
  return (
    <Column testID="summary-lifts">
      <Text variant="label">Against last time</Text>
      {results.map((r, i) => (
        <Column
          key={`${r.name}-${i}`}
          accessible
          aria-label={[r.name, r.did, `Against last time: ${r.change}`, r.next ? `Next time: ${r.next}` : null]
            .filter(Boolean)
            .join('. ')}
          minHeight={size.sheetRow}
          justifyContent="center"
          paddingVertical="s"
          borderTopWidth={i ? 1 : 0}
          borderTopColor="hairline"
          gap="hair"
        >
          <Row justifyContent="space-between" columnGap="m" flexWrap="wrap">
            <Text variant="strong" flexShrink={1}>
              {r.name}
            </Text>
            <Text variant="strong">{r.change}</Text>
          </Row>
          <Text variant="meta">{r.next ? `${r.did} · next ${r.next}` : r.did}</Text>
        </Column>
      ))}
    </Column>
  );
}
