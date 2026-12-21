import { blockPhase, type BlockProgress, type Program, type UpNext } from '@/domain/lifting';
import { weekTotals, type SessionPreview } from '@/domain/lifting/programEdit';
import { space } from '@/ui/tokens';
import { Button, Card, Column, Label, Row, Text } from '@/ui/kit';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "6 lifts · 17 sets · about 65 min" */
export const previewLine = (p: SessionPreview) =>
  [plural(p.lifts, 'lift'), plural(p.sets, 'set'), p.minutes > 0 ? `about ${p.minutes} min` : null].filter(Boolean).join(' · ');

/** Week "3 of 6", this week's sets against week 1, and a bar per week. */
function BlockWeeks({ block, preview }: { block: BlockProgress; preview: SessionPreview }) {
  const phase = blockPhase(block);
  const totals = weekTotals(preview.base, block.weeks);
  const first = totals[0] ?? preview.sets;
  const more = preview.sets - first;
  const detail =
    phase === 'deload'
      ? 'Deload: half the sets at 90%'
      : more > 0
        ? `${plural(preview.sets, 'set')}, ${more} more than week 1`
        : plural(preview.sets, 'set');
  return (
    <Column gap="s" testID="block-weeks">
      <Column gap={2}>
        <Text variant="strong">{`Week ${block.week} of ${block.weeks}`}</Text>
        <Text variant="small" tone="muted">
          {detail}
        </Text>
      </Column>
      <Row
        gap="xs"
        accessible
        aria-label={`Sets by week: ${totals.map((n, i) => `week ${i + 1}, ${n}${i === block.week - 1 ? ', this week' : ''}`).join('; ')}`}
      >
        {totals.map((n, i) => {
          const now = i === block.week - 1;
          return (
            <Column key={i} flex={1} alignItems="center" gap="xs">
              <Column
                alignSelf="stretch"
                height={now ? space.s : space.xs}
                borderRadius="s"
                backgroundColor={now ? 'ink' : i < block.week - 1 ? 'muted' : 'track'}
              />
              <Text variant="small" tone={now ? 'ink' : 'muted'} fontWeight={now ? '700' : '400'}>
                {n}
              </Text>
            </Column>
          );
        })}
      </Row>
    </Column>
  );
}

/**
 * The session to do next, with one tap to start it. On a rest day in a
 * rotation it says so and keeps the session as a smaller button.
 */
export function UpNextCard({
  program,
  next,
  preview,
  onStart,
}: {
  program: Program;
  next: UpNext;
  preview: SessionPreview;
  onStart: () => void;
}) {
  const rest = next.restToday;
  const block = program.kind === 'block' && program.block && blockPhase(program.block) !== 'finished' ? program.block : null;
  return (
    <Card testID="lift-upnext">
      <Label>{rest ? 'Today' : 'Up next'}</Label>
      <Column gap={2}>
        <Text variant="largeTitle">{rest ? 'Rest day' : next.routine.name}</Text>
        <Text tone="muted">{rest ? `Next session: ${next.routine.name}` : previewLine(preview)}</Text>
        {rest ? (
          <Text variant="small" tone="muted">
            {previewLine(preview)}
          </Text>
        ) : null}
      </Column>
      {block ? <BlockWeeks block={block} preview={preview} /> : null}
      <Button title={`Start ${next.routine.name}`} kind={rest ? 'secondary' : 'primary'} testID="lift-start" onPress={onStart} />
    </Card>
  );
}
