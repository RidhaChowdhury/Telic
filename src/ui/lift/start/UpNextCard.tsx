import { blockPhase, type BlockProgress, type Program, type UpNext } from '@/domain/lifting';
import { weekTotals, type SessionPreview } from '@/domain/lifting/programEdit';
import { space, weight } from '@/ui/tokens';
import { Button, Card, Column, Hairline, Label, Row, Text } from '@/ui/kit';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "6 lifts · 17 sets · about 65 min" */
export const previewLine = (p: SessionPreview) =>
  [plural(p.lifts, 'lift'), plural(p.sets, 'set'), p.minutes > 0 ? `about ${p.minutes} min` : null].filter(Boolean).join(' · ');

/** "19 sets, 2 more than week 1", or the deload's rule. */
function blockLine(block: BlockProgress, preview: SessionPreview): string {
  if (blockPhase(block) === 'deload') return 'Deload: half the sets at 90%';
  const more = preview.sets - (weekTotals(preview.base, block.weeks)[0] ?? preview.sets);
  return more > 0 ? `${plural(preview.sets, 'set')}, ${more} more than week 1` : plural(preview.sets, 'set');
}

/** "6 lifts · 19 sets, 2 more than week 1 · about 65 min" */
const blockSessionLine = (block: BlockProgress, p: SessionPreview) =>
  [plural(p.lifts, 'lift'), blockLine(block, p), p.minutes > 0 ? `about ${p.minutes} min` : null].filter(Boolean).join(' · ');

/** One small bar per week with its sets. This week is dark and bold. */
function BlockBars({ block, preview }: { block: BlockProgress; preview: SessionPreview }) {
  const totals = weekTotals(preview.base, block.weeks);
  return (
    <Row
      gap="xs"
      accessible
      aria-label={`Sets by week: ${totals.map((n, i) => `week ${i + 1}, ${n}${i === block.week - 1 ? ', this week' : ''}`).join('; ')}`}
      testID="block-weeks"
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
            <Text variant="small" tone={now ? 'ink' : 'muted'} fontWeight={now ? weight.bold : weight.regular}>
              {n}
            </Text>
          </Column>
        );
      })}
    </Row>
  );
}

/**
 * The session to do next, with one tap to start it. In a block the week comes
 * first and the bars last. On a rest day in a rotation it says so and keeps
 * the session as a smaller button.
 */
export function UpNextCard({
  program,
  next,
  preview,
  onStart,
  onStartLighter,
}: {
  program: Program;
  next: UpNext;
  preview: SessionPreview;
  onStart: () => void;
  /** Only on a Recover day. Null hides it. */
  onStartLighter: (() => void) | null;
}) {
  const rest = next.restToday;
  const block = program.kind === 'block' && program.block && blockPhase(program.block) !== 'finished' ? program.block : null;
  return (
    <Card testID="lift-upnext">
      <Label>{rest ? 'Today' : block ? `Week ${block.week} of ${block.weeks}` : 'Up next'}</Label>
      <Column gap="xs">
        <Text variant="tileValue">{rest ? 'Rest day' : next.routine.name}</Text>
        <Text tone="muted">
          {rest ? `Next session: ${next.routine.name}` : block ? blockSessionLine(block, preview) : previewLine(preview)}
        </Text>
        {rest ? (
          <Text variant="small" tone="muted">
            {previewLine(preview)}
          </Text>
        ) : null}
      </Column>
      <Column>
        {next.routine.exercises.map((e, i) => (
          <Column key={e.key}>
            <Hairline />
            <Row paddingVertical="s" alignItems="center" gap="m">
              <Text flex={1}>{e.name}</Text>
              <Text
                variant="strong"
                tone={rest ? 'muted' : 'ink'}
              >{`${plural(preview.counts[i]!, 'set')} · ${e.repMin} to ${e.repMax}`}</Text>
            </Row>
          </Column>
        ))}
      </Column>
      <Button title={`Start ${next.routine.name}`} kind={rest ? 'quiet' : 'primary'} testID="lift-start" onPress={onStart} />
      {onStartLighter ? (
        <Column gap="xs">
          <Button
            title={`Start lighter ${next.routine.name}`}
            kind="secondary"
            testID="lift-start-lighter"
            onPress={onStartLighter}
          />
          <Text variant="small" tone="muted">
            Today says Recover. Lighter is one set less on each lift. It does not change your next weights.
          </Text>
        </Column>
      ) : null}
      {block ? <BlockBars block={block} preview={preview} /> : null}
    </Card>
  );
}
