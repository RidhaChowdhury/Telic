import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { blockPhase, type BlockProgress, type Program } from '@/domain/lifting';
import type { Changed, LiftDay, Ready } from '@/domain/lifting/day';
import { weekTotals, type SessionPreview } from '@/domain/lifting/programEdit';
import { sessionTotals } from '@/domain/lifting/summary';
import type { WorkoutSession } from '@/domain/log';
import type { DayKey } from '@/domain/types';
import { Button, Card, ChevronRight, Column, Hairline, Icon, Label, Row, Text } from '@/ui/kit';
import { size, space, weight } from '@/ui/tokens';

import { LiftRows, OutRows } from './LiftRows';
import { hurtText, nextLine, otherReasons, plural, previewLine } from './words';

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

/** What hurts and the lifts that are out for it. Opens the coach, where it is explained. */
export function HurtRow({ hurts, onPress }: { hurts: Parameters<typeof hurtText>[0]; onPress: () => void }) {
  const { title, detail } = hurtText(hurts);
  return (
    <Pressable
      onPress={onPress}
      testID="lift-hurting"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail} Opens Coach`}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Hairline />
      <Row minHeight={size.tap} alignItems="center" gap="m" paddingTop="s">
        <Column flex={1} gap="hair">
          <Text variant="strong">{title}</Text>
          <Text variant="small" tone="muted">
            {detail}
          </Text>
        </Column>
        <Icon icon={ChevronRight} color="muted" small />
      </Row>
    </Pressable>
  );
}

/** Why today is not as planned. */
function Reasons({ changed, onHurting }: { changed: Changed; onHurting: () => void }) {
  const { hurts } = changed;
  const out = [...(hurts?.out ?? []), ...(changed.trip?.out ?? []), ...(changed.short?.out ?? [])];
  return (
    <>
      <OutRows lifts={out} />
      {hurts ? <HurtRow hurts={hurts} onPress={onHurting} /> : null}
      {otherReasons(changed).map((line) => (
        <Text key={line} variant="small" tone="muted" testID="lift-changed">
          {line}
        </Text>
      ))}
    </>
  );
}

/** Today's workout: every lift, what is different from the plan and why, and one Start. In a block the week comes first. */
export function TrainingCard({
  program,
  ready,
  onStart,
  onStartLighter,
  onHurting,
}: {
  program: Program | null;
  ready: Ready;
  onStart: () => void;
  /** Only on a Recover day. Null hides it. */
  onStartLighter: (() => void) | null;
  onHurting: () => void;
}) {
  const { name } = ready.routine;
  const block = program?.kind === 'block' && program.block && blockPhase(program.block) !== 'finished' ? program.block : null;
  return (
    <Card testID="lift-upnext">
      <Label>{block ? `Week ${block.week} of ${block.weeks}` : 'Today'}</Label>
      <Column gap="xs">
        <Text variant="tileValue">{name}</Text>
        <Text tone="muted">{block ? blockSessionLine(block, ready.preview) : previewLine(ready.preview)}</Text>
      </Column>
      <LiftRows ready={ready} />
      <Reasons changed={ready.changed} onHurting={onHurting} />
      <Button title={`Start ${name}`} testID="lift-start" onPress={onStart} />
      {onStartLighter ? (
        <Column gap="xs">
          <Button title={`Start lighter ${name}`} kind="secondary" testID="lift-start-lighter" onPress={onStartLighter} />
          <Text variant="small" tone="muted">
            Today says Recover. Lighter is one set less on each lift. It does not change your next weights.
          </Text>
        </Column>
      ) : null}
      {block ? <BlockBars block={block} preview={ready.preview} /> : null}
    </Card>
  );
}

/** A day without lifting: what comes next and when, and the way to do it today all the same. */
export function RestCard({
  day,
  today,
  title,
  onStart,
  onHurting,
  children,
}: {
  day: LiftDay;
  today: DayKey;
  /** "Rest day". Null after a workout: that card is above. */
  title: string | null;
  onStart: () => void;
  onHurting: () => void;
  /** Under the title: why there is no lifting today. */
  children?: ReactNode;
}) {
  const { next, ready } = day;
  if (!title && !next) return null;
  return (
    <Card testID="lift-upnext">
      {title ? (
        <Column gap="xs">
          <Label>Today</Label>
          <Text variant="tileValue">{title}</Text>
        </Column>
      ) : null}
      {children}
      {next ? <Text variant="strong">{nextLine(next, today)}</Text> : null}
      {ready ? (
        <>
          <Text variant="small" tone="muted">
            {previewLine(ready.preview)}
          </Text>
          <LiftRows ready={ready} muted />
          {/* The day itself is explained first. Saying the same of the next one would be twice. */}
          {children ? null : <Reasons changed={ready.changed} onHurting={onHurting} />}
          <Button
            title={next?.day === null ? `Start ${ready.routine.name}` : `Start ${ready.routine.name} anyway`}
            kind="quiet"
            testID="lift-start"
            onPress={onStart}
          />
        </>
      ) : null}
    </Card>
  );
}

/** It was a day for lifting, and what hurts, a trip or a short day left too little of it. */
export function OutReasons({ out, onHurting }: { out: NonNullable<LiftDay['out']>; onHurting: () => void }) {
  return (
    <Column gap="s" testID="lift-out">
      <Text tone="muted">{`Too little of ${out.name} is left today, so the day is free. Your plan stays as it is.`}</Text>
      <Reasons changed={out.changed} onHurting={onHurting} />
    </Column>
  );
}

/** Sick: nothing is offered, and nothing is lost. */
export function PausedReason() {
  return <Text tone="muted">You are sick, so your plan waits. Nothing is lost.</Text>;
}

/** A workout that was finished today. */
export function DoneCard({ session, onOpen, primary }: { session: WorkoutSession; onOpen: () => void; primary: boolean }) {
  const t = sessionTotals(session);
  return (
    <Card testID="lift-done">
      <Label>Done today</Label>
      <Column gap="xs">
        <Text variant="tileValue">{session.title}</Text>
        <Text tone="muted">{[`${t.minutes} min`, plural(t.workSets, 'set')].join(' · ')}</Text>
      </Column>
      <Button title="See workout" kind={primary ? 'primary' : 'quiet'} testID="lift-see-done" onPress={onOpen} />
    </Card>
  );
}
