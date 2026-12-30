import { Pressable, useWindowDimensions, View } from 'react-native';

import type { Band } from '@/domain/types';
import { Column, Row, Text } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

import { BAR, markWidth } from './bar';

/** One lift in the bar. */
export interface BarLift {
  readonly key: string;
  /** Place in the workout, from 0. */
  readonly index: number;
  readonly name: string;
  /** "Bench" */
  readonly label: string;
  /** Work sets: done, and in all. */
  readonly done: number;
  readonly total: number;
  readonly skipped: boolean;
  /** Its page is on screen. */
  readonly shown: boolean;
  /** Its set is the one to do now. */
  readonly turn: boolean;
}

export type LiftAction = 'earlier' | 'later' | 'remove';

const ACTIONS: { name: LiftAction; label: string }[] = [
  { name: 'earlier', label: 'Move earlier' },
  { name: 'later', label: 'Move later' },
  { name: 'remove', label: 'Remove from this workout' },
];

/** Tab labels grow with the text size up to here. All lifts lists the full names at any size. */
export const MAX_TAB_SCALE = 1.5;
export function useTabSize() {
  const scale = Math.min(MAX_TAB_SCALE, Math.max(1, useWindowDimensions().fontScale));
  return { width: Math.round(size.liftTab * scale), height: Math.round(size.liftTabHeight * (1 + (scale - 1) / 2)) };
}

/**
 * One lift in the bar, or a superset drawn as one. This is the only place that
 * decides how a superset looks: it is given its lifts in order, how far each
 * one is, which one shows and whose turn it is, for any number of lifts.
 */
export function LiftUnit({
  lifts,
  band,
  lifted,
  hole,
  part,
  onPress,
  onAction,
}: {
  lifts: readonly BarLift[];
  /** Colours the set to do. The panel above names the band. */
  band: Band | null;
  /** Held up by a finger. */
  lifted?: boolean;
  /** This lift is over the trash: leave it out and close the gap. */
  hole?: string | null;
  /** Width of one lift, needed to close the gap. */
  part?: number;
  onPress?: (key: string) => void;
  onAction?: (key: string, action: LiftAction) => void;
}) {
  const p = usePalette();
  const tab = useTabSize();
  const gone = hole ? lifts.findIndex((l) => l.key === hole) : -1;
  return (
    <Row gap={BAR.gap} flexGrow={1}>
      {lifts.map((lift, i) => {
        const strong = lift.shown || lifted;
        const joined = i > 0 && gone < 0;
        return (
          <Pressable
            key={lift.key}
            onPress={onPress ? () => onPress(lift.key) : undefined}
            testID={onPress ? `lift-tab-${lift.index}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: lift.shown }}
            accessibilityLabel={`${lift.name}, ${lift.skipped ? 'skipped' : `${lift.done} of ${lift.total} sets`}${joinedWith(lifts, i)}`}
            accessibilityHint={onAction ? 'Hold to sort or remove' : undefined}
            accessibilityActions={onAction ? ACTIONS : undefined}
            onAccessibilityAction={onAction ? (e) => onAction(lift.key, e.nativeEvent.actionName as LiftAction) : undefined}
            style={{
              flexGrow: 1,
              flexShrink: 0,
              flexBasis: tab.width,
              height: tab.height,
              alignItems: 'center',
              justifyContent: 'center',
              gap: space.s,
              borderRadius: radius.m,
              borderWidth: 1,
              borderColor: lifted ? p.ink : 'transparent',
              backgroundColor: lifted ? p.lift : lift.shown ? p.tone : 'transparent',
              opacity: i === gone ? 0 : 1,
              transform: [{ translateX: gone >= 0 && i > gone ? -((part ?? tab.width) + BAR.gap) : 0 }],
            }}
          >
            {joined ? <SupersetMark /> : null}
            <Row gap="mark" alignItems="center">
              {Array.from({ length: lift.total }, (_, n) => (
                <Column
                  key={n}
                  width={markWidth(lift.total)}
                  height={size.segment}
                  borderRadius="segment"
                  backgroundColor={n < lift.done ? 'ink' : n === lift.done && lift.turn ? (band ?? 'muted') : 'track'}
                />
              ))}
            </Row>
            <Text
              variant="tabLabel"
              tone={strong ? 'ink' : 'muted'}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_TAB_SCALE}
              textDecorationLine={lift.skipped ? 'line-through' : 'none'}
              paddingHorizontal="hair"
            >
              {lift.label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

const joinedWith = (lifts: readonly BarLift[], i: number) =>
  lifts.length > 1
    ? `, superset with ${lifts
        .filter((_, j) => j !== i)
        .map((l) => l.name)
        .join(' and ')}`
    : '';

/** Joins two lifts of a superset: a short line between their sets. */
function SupersetMark() {
  const p = usePalette();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: -space.gap,
        top: size.liftTabHeight / 2 - space.gap,
        width: space.m,
        height: size.rule,
        backgroundColor: p.ink,
      }}
    />
  );
}
