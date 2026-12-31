import { useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';

import { dropIndex } from '@/domain/lifting/routineEdit';
import { DragIcon, DeleteIcon, Icon, Text } from '@/ui/kit';
import { size, space } from '@/ui/tokens';

/** Room a row leaves on its left for the drag handle. */
export const HANDLE_WIDTH = size.tap;
const JOIN_GAP = space.xs;
const SWIPE_TO_REMOVE = 96;

interface Drag {
  from: number;
  over: number;
  /** Height of the dragged row and the gap under it: how far its neighbours slide. */
  slot: number;
}

/**
 * A short list that can be reordered by dragging a handle and emptied by
 * swiping a row left. The handle sits over the row's left edge, so scrolling
 * from anywhere else still works. Rows reserve HANDLE_WIDTH for it.
 */
export function DragList<T>({
  items,
  keyOf,
  renderItem,
  tightAfter,
  flush,
  side = 'left',
  onMove,
  onRemove,
  onDragChange,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** Rows that belong together (a superset) sit closer to the next row. */
  tightAfter?: (index: number) => boolean;
  /** Hairline-ruled rows touch: no space between them. */
  flush?: boolean;
  /** Where the handle is. Rows leave HANDLE_WIDTH free there. */
  side?: 'left' | 'right';
  onMove: (from: number, to: number) => void;
  /** Swiping a row left removes it. Without this, rows do not swipe. */
  onRemove?: (index: number) => void;
  /** Lets the screen fold open cards away while a row is lifted. */
  onDragChange?: (dragging: boolean) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const heights = useRef(new Map<string, number>());

  const gapAfter = (i: number) => (flush ? 0 : tightAfter?.(i) ? JOIN_GAP : space.s);
  const slotOf = (i: number) => (heights.current.get(keyOf(items[i]!)) ?? 0) + gapAfter(i);

  const start = (from: number) => {
    live.current = { from, over: from, slot: slotOf(from) };
    setDrag(live.current);
    onDragChange?.(true);
  };
  const update = (from: number, dy: number) => {
    if (!live.current) return;
    const over = dropIndex(
      from,
      dy,
      items.map((_, j) => slotOf(j)),
    );
    if (over !== live.current.over) {
      live.current = { ...live.current, over };
      setDrag(live.current);
    }
  };
  const end = (canceled: boolean) => {
    const d = live.current;
    if (!d) return;
    live.current = null;
    setDrag(null);
    onDragChange?.(false);
    if (!canceled && d.over !== d.from) onMove(d.from, d.over);
  };

  const shiftFor = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.over && i > drag.from && i <= drag.over) return -drag.slot;
    if (drag.from > drag.over && i >= drag.over && i < drag.from) return drag.slot;
    return 0;
  };

  return (
    // Expo Router's stack may not provide a root view, and a detector needs one.
    <GestureHandlerRootView style={styles.root}>
      {items.map((item, i) => {
        const key = keyOf(item);
        return (
          <Row
            key={key}
            gap={gapAfter(i)}
            lifted={drag?.from === i}
            shift={shiftFor(i)}
            onHeight={(h) => heights.current.set(key, h)}
            onStart={() => start(i)}
            onUpdate={(dy) => update(i, dy)}
            onEnd={end}
            handleID={`drag-handle-${i}`}
            side={side}
            onRemove={onRemove ? () => onRemove(i) : undefined}
          >
            {renderItem(item, i)}
          </Row>
        );
      })}
    </GestureHandlerRootView>
  );
}

function Row({
  children,
  gap,
  lifted,
  shift,
  onHeight,
  onStart,
  onUpdate,
  onEnd,
  handleID,
  side,
  onRemove,
}: {
  children: ReactNode;
  gap: number;
  lifted: boolean;
  shift: number;
  onHeight: (h: number) => void;
  onStart: () => void;
  onUpdate: (dy: number) => void;
  onEnd: (canceled: boolean) => void;
  handleID: string;
  side: 'left' | 'right';
  onRemove?: () => void;
}) {
  const [dy] = useState(() => new Animated.Value(0));
  const [dx] = useState(() => new Animated.Value(0));

  const handle = usePanGesture({
    runOnJS: true,
    minDistance: 4,
    onActivate: onStart,
    onUpdate: (e) => {
      dy.setValue(e.translationY);
      onUpdate(e.translationY);
    },
    onFinalize: (e) => {
      dy.setValue(0);
      onEnd(e.canceled);
    },
  });

  const swipe = usePanGesture({
    runOnJS: true,
    enabled: !!onRemove,
    activeOffsetX: [-16, 16],
    failOffsetY: [-12, 12],
    onUpdate: (e) => dx.setValue(Math.min(0, e.translationX)),
    onDeactivate: (e) => {
      if (!e.canceled && e.translationX < -SWIPE_TO_REMOVE) onRemove?.();
    },
    onFinalize: () => dx.setValue(0),
  });

  return (
    <Animated.View
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={{ marginBottom: gap, zIndex: lifted ? 10 : 0, transform: [{ translateY: lifted ? dy : shift }] }}
    >
      <View>
        {onRemove ? (
          <View style={styles.backdrop} pointerEvents="none">
            <Icon icon={DeleteIcon} color="muted" small />
            <Text variant="small" tone="muted">
              Remove
            </Text>
          </View>
        ) : null}
        <GestureDetector gesture={swipe}>
          <Animated.View style={{ transform: [{ translateX: dx }] }}>{children}</Animated.View>
        </GestureDetector>
        <GestureDetector gesture={handle}>
          {/* VoiceOver passes it by, because nothing in it is accessible: the row has Move earlier and Move later. It is not
              hidden from accessibility, or a test on the phone could not find its testID either. */}
          <Animated.View
            testID={handleID}
            accessible={false}
            style={[styles.handle, side === 'right' ? styles.right : styles.left, { transform: [{ translateX: dx }] }]}
          >
            <Icon icon={DragIcon} color="muted" />
          </Animated.View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignSelf: 'stretch' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: space.m,
    gap: space.xs,
  },
  handle: { position: 'absolute', width: HANDLE_WIDTH, alignItems: 'center', justifyContent: 'center' },
  left: { left: 0, top: 0, height: size.tap + space.s },
  // The whole height of the row: a superset's rows drag as one.
  right: { right: 0, top: 0, bottom: 0 },
});
