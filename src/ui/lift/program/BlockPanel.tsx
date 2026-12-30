import { useState } from 'react';

import { blockPhase, startDeload, type Program, type Routine } from '@/domain/lifting';
import { endBlock, setBlockWeeks, startAnotherBlock, weekTotals } from '@/domain/lifting/programEdit';
import { BLOCK_WEEKS } from '@/domain/lifting/programs';
import { Button, Card, Column, Hairline, Label, Row, Stepper, Text } from '@/ui/kit';

/** A block of weeks: where it is, how long, what each week plans, and the ways to change it. */
export function BlockPanel({
  program,
  routines,
  onChange,
}: {
  program: Program;
  routines: readonly Routine[];
  onChange: (p: Program) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const block = program.block;
  if (!block) return null;
  const phase = blockPhase(block);
  const sessions = program.days.flatMap((id, i) => {
    const r = id === null ? undefined : routines.find((x) => x.id === id);
    return r ? [{ i, r }] : [];
  });

  if (phase === 'finished') {
    return (
      <Card testID="program-block-finished">
        <Label>Block</Label>
        <Text variant="strong">Block finished</Text>
        <Text tone="muted">{`All ${block.weeks} weeks are done.`}</Text>
        <Button title="Start another block" testID="program-new-block" onPress={() => onChange(startAnotherBlock(program))} />
        <Button
          title="Switch to weekly rotation"
          kind="quiet"
          testID="program-to-rotation"
          onPress={() => onChange(endBlock(program))}
        />
      </Card>
    );
  }

  return (
    <Card testID="program-block">
      <Label>Block</Label>
      <Column gap="xs">
        <Text variant="largeTitle" testID="program-block-week">{`Week ${block.week} of ${block.weeks}`}</Text>
        {phase === 'deload' ? (
          <Text tone="muted">Deload: half the sets at 90%</Text>
        ) : (
          <Text tone="muted">{`The last week is the deload. A week ends when its ${sessions.length === 1 ? 'session is' : 'sessions are'} done.`}</Text>
        )}
      </Column>
      <Stepper
        label="Weeks"
        testID="program-weeks"
        value={block.weeks}
        min={Math.max(BLOCK_WEEKS.min, block.week)}
        max={BLOCK_WEEKS.max}
        format={(v) => `${v} weeks`}
        onChange={(v) => v !== null && onChange(setBlockWeeks(program, v))}
      />
      {sessions.length ? (
        <Column gap="s">
          <Text variant="label">Planned sets by week</Text>
          {sessions.map(({ i, r }) => (
            <Column key={i} gap="xs">
              <Hairline />
              <Text>{r.name}</Text>
              <Text variant="strong" testID={`program-sets-${i}`}>
                {weekTotals(
                  r.exercises.map((e) => e.sets),
                  block.weeks,
                ).join(' · ')}
              </Text>
            </Column>
          ))}
          <Text variant="small" tone="muted">
            {`One more set each week, then half of week 1 in week ${block.weeks}.`}
          </Text>
        </Column>
      ) : null}
      {phase === 'build' ? (
        <Button
          title="Start deload now"
          kind="quiet"
          testID="program-start-deload"
          onPress={() => onChange({ ...program, block: startDeload(block) })}
        />
      ) : null}
      {confirming ? (
        <Column gap="s" testID="program-end-confirm">
          <Text>End this block? Your days stay and the program becomes a weekly rotation.</Text>
          <Row gap="s">
            <Column flex={1}>
              <Button title="Cancel" kind="quiet" testID="program-end-cancel" onPress={() => setConfirming(false)} />
            </Column>
            <Column flex={1}>
              <Button
                compact
                title="End block"
                testID="program-end-block-confirm"
                onPress={() => {
                  setConfirming(false);
                  onChange(endBlock(program));
                }}
              />
            </Column>
          </Row>
        </Column>
      ) : (
        <Button title="End block" kind="quiet" testID="program-end-block" onPress={() => setConfirming(true)} />
      )}
    </Card>
  );
}
