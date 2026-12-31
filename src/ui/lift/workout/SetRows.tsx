import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { effortSpoken, effortText, formatGoal, type EffortScale } from '@/domain/lifting';
import type { LiftSet, WeightUnit } from '@/domain/log';
import { ChevronDown, ChevronUp, Column, DoneIcon, Icon, Row, Text } from '@/ui/kit';
import { size, space, usePalette } from '@/ui/theme';

/** "W1" for warm-ups, "3" for work sets. */
export const rowNumber = (kind: 'work' | 'warmup', n: number) => (kind === 'warmup' ? `W${n}` : String(n));

const STYLE_NOTE = { drop: 'Drop set', failure: 'To failure' } as const;

function Line({
  number,
  load,
  side,
  tone,
  strong,
}: {
  number: string;
  load: string;
  side: string | null;
  tone: 'ink' | 'muted';
  strong: boolean;
}) {
  return (
    <>
      <Column minWidth={size.rowKey - space.s}>
        <Text variant="strong" tone={tone} textAlign="left">
          {number}
        </Text>
      </Column>
      <Text variant={strong ? 'strong' : 'body'} tone={tone} textAlign="left" flexGrow={1}>
        {load}
      </Text>
      {side ? <Text variant="meta">{side}</Text> : null}
    </>
  );
}

/**
 * One set of the lift: number, load, and at the end what it was last time, or
 * how it is done. A finished one opens again when tapped, and its effort can
 * be changed. The one to do now is ink, the ones after it muted.
 */
export function SetRow({
  testID,
  number,
  set,
  now,
  last,
  unit,
  showEffort,
  scale,
  onReopen,
  onEffort,
}: {
  testID: string;
  number: string;
  set: LiftSet;
  /** The set in the panel. */
  now: boolean;
  last: string | null;
  unit: WeightUnit;
  /** False for warm-ups, and when effort is turned off. */
  showEffort: boolean;
  scale: EffortScale;
  onReopen: () => void;
  onEffort: () => void;
}) {
  const p = usePalette();
  // The row keeps both parts of a drop set in view; the panel shows the one being done.
  const load = formatGoal({ ...set, dropping: undefined }, unit);
  const warm = set.kind === 'warmup';
  const kind = set.style ? STYLE_NOTE[set.style] : null;
  const row = {
    minHeight: size.tap,
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    alignContent: 'center' as const,
    columnGap: space.s,
  };
  if (!set.done) {
    const spoken = [`Set ${number}`, load || 'no target yet', now ? 'to do now' : null, kind, last ? `last time ${last}` : null];
    return (
      <Column
        testID={testID}
        accessible
        aria-label={spoken.filter(Boolean).join(', ')}
        style={{ ...row, borderTopWidth: 1, borderTopColor: p.hairline }}
      >
        <Line
          number={number}
          load={load || '–'}
          side={kind ?? (last ? `Last ${last}` : null)}
          tone={now ? 'ink' : 'muted'}
          strong={now}
        />
      </Column>
    );
  }
  const effort = effortText(set.rir, scale);
  const effortSaid = effortSpoken(set.rir, scale);
  return (
    <Row testID={testID} alignItems="center" gap="xs" borderTopWidth={1} borderTopColor="hairline">
      <Pressable
        onPress={onReopen}
        accessibilityRole="button"
        accessibilityLabel={
          [`Set ${number}, ${load}, done`, kind, effortSaid].filter(Boolean).join(', ') + '. Tap to open it again'
        }
        style={({ pressed }) => ({ ...row, flex: 1, opacity: pressed ? 0.6 : 1 })}
      >
        <Line number={number} load={load} side={last ? `Last ${last}` : null} tone={warm ? 'muted' : 'ink'} strong={!warm} />
      </Pressable>
      {showEffort ? (
        <Pressable
          onPress={onEffort}
          accessibilityRole="button"
          accessibilityLabel={effortSaid ? `Effort, ${effortSaid}` : 'Add effort'}
          style={({ pressed }) => ({
            minHeight: size.tap,
            minWidth: size.tap,
            justifyContent: 'center',
            alignItems: 'flex-end',
            paddingLeft: space.xs,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text variant="meta">{effort ?? 'Effort'}</Text>
        </Pressable>
      ) : null}
      <Icon icon={DoneIcon} color={warm ? 'muted' : 'ink'} small />
    </Row>
  );
}

/** The finished warm-ups as one row. Tap to see them. */
export function WarmupsFold({
  count,
  open,
  onPress,
  children,
}: {
  count: number;
  open: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const p = usePalette();
  const label = `${count} ${count === 1 ? 'warm-up' : 'warm-ups'} done`;
  return (
    <Column>
      <Pressable
        onPress={onPress}
        testID="warmups-fold"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={label}
        style={({ pressed }) => ({
          minHeight: size.tap,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTopWidth: 1,
          borderTopColor: p.hairline,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text variant="meta">{label}</Text>
        <Icon icon={open ? ChevronUp : ChevronDown} color="muted" small />
      </Pressable>
      {open ? children : null}
    </Column>
  );
}
