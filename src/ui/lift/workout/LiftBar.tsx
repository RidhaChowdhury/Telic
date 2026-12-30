import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Band } from '@/domain/types';
import { feel } from '@/ui/feel';
import { AllLiftsIcon, Icon, Text, TrashCan } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';
import { useReduceMotion } from '@/ui/useReduceMotion';

import { BAR, edgeScroll, heldBy, landedLeft, landsAt, leftOf, overTrash, slideOf, TABS_LEFT, TRASH_MIDDLE } from './bar';
import { LiftUnit, MAX_TAB_SCALE, useTabSize, type BarLift, type LiftAction } from './LiftUnit';

interface Hold {
  /** The lift under the finger, and the unit it moves with. */
  key: string;
  from: number;
  to: number;
  over: boolean;
  /** Widths when it was picked up: nothing resizes while a finger is down. */
  widths: number[];
  /** Width of one lift of the held unit. */
  part: number;
}

const ease = Easing.out(Easing.ease);

/**
 * The lifts of the workout at the bottom of the screen. Tap one to see it.
 * Hold one and slide it to sort, or slide it onto the trash can, which takes
 * the place of All while a lift is held. Nothing else on screen moves.
 */
export function LiftBar({
  units,
  band,
  onAll,
  onPress,
  onAction,
  onSort,
  onRemove,
}: {
  /** Lifts in order. A superset is one unit. */
  units: readonly (readonly BarLift[])[];
  band: Band | null;
  onAll: () => void;
  onPress: (key: string) => void;
  onAction: (key: string, action: LiftAction) => void;
  /** Moves the unit with this lift to another place among the units. */
  onSort: (key: string, to: number) => void;
  onRemove: (key: string) => void;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const still = useReduceMotion();
  const tab = useTabSize();
  const [hold, setHold] = useState<Hold | null>(null);
  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));
  const [fade] = useState(() => new Animated.Value(1));

  // What the gesture reads and writes between renders.
  const live = useRef<Hold | null>(null);
  const finger = useRef({ x: 0, y: 0, startX: 0, startScroll: 0 });
  const scroll = useRef(0);
  const barWidth = useRef(0);
  const scroller = useRef<ScrollViewInstance>(null);
  // Only widths: after sorting, a lift's place follows from the order.
  const slots = useRef(new Map<string, number>());
  const timers = useRef<{ frame?: number; end?: ReturnType<typeof setTimeout> }>({});
  const letGoAt = useRef(0);
  useEffect(() => {
    const t = timers.current;
    return () => {
      if (t.frame) cancelAnimationFrame(t.frame);
      clearTimeout(t.end);
    };
  }, []);

  const idOf = (unit: readonly BarLift[]) => unit.map((l) => l.key).join('+');
  const change = (h: Hold | null) => {
    live.current = h;
    setHold(h);
  };
  const glide = (moves: [Animated.Value, number][], ms: number) => {
    if (still) moves.forEach(([v, to]) => v.setValue(to));
    else
      Animated.parallel(
        moves.map(([v, to]) => Animated.timing(v, { toValue: to, duration: ms, easing: ease, useNativeDriver: false })),
      ).start();
  };

  const place = () => {
    const h = live.current;
    if (!h) return;
    const travel = finger.current.x - finger.current.startX;
    const dx = heldBy(travel + scroll.current - finger.current.startScroll, h.widths, h.from, scroll.current);
    const left = TABS_LEFT + leftOf(h.widths, h.from) + dx - scroll.current;
    const over = overTrash(h.over, { x: finger.current.x, y: finger.current.y, travel, tileLeft: left });
    const to = over ? h.from : landsAt(h.from, dx, h.widths);
    if (over && !h.over) {
      feel.passed();
      glide(
        [
          [x, TRASH_MIDDLE - h.part / 2],
          [y, -BAR.trashRaise],
          [scale, BAR.trashScale],
        ],
        BAR.fadeMs,
      );
    } else if (!over && h.over) {
      glide(
        [
          [y, -BAR.raise],
          [scale, BAR.raisedScale],
        ],
        BAR.fadeMs,
      );
    }
    if (!over) {
      x.stopAnimation();
      x.setValue(left);
      if (to !== h.to) feel.passed();
    }
    if (over !== h.over || to !== h.to) change({ ...h, over, to });
  };

  const roll = () => {
    const h = live.current;
    if (!h) return;
    const step = edgeScroll({ x: finger.current.x, travel: finger.current.x - finger.current.startX }, barWidth.current, h.over);
    if (step) {
      const room = Math.max(0, leftOf(h.widths, h.widths.length) - BAR.gap - (barWidth.current - TABS_LEFT - BAR.padSide));
      const next = Math.min(room, Math.max(0, scroll.current + step));
      if (next !== scroll.current) {
        scroll.current = next;
        scroller.current?.scrollTo({ x: next, animated: false });
        place();
      }
    }
    timers.current.frame = requestAnimationFrame(roll);
  };

  const pick = (fx: number, fy: number) => {
    if (live.current || fx < TABS_LEFT) return;
    const at = fx - TABS_LEFT + scroll.current;
    const widths = units.map((u) => slots.current.get(idOf(u)) ?? 0);
    const from = widths.findIndex((w, i) => at >= leftOf(widths, i) && at <= leftOf(widths, i) + w);
    if (from < 0) return;
    const n = units[from]!.length;
    const part = (widths[from]! - BAR.gap * (n - 1)) / n;
    const member = Math.min(n - 1, Math.floor((at - leftOf(widths, from)) / (part + BAR.gap)));
    clearTimeout(timers.current.end);
    finger.current = { x: fx, y: fy, startX: fx, startScroll: scroll.current };
    x.setValue(TABS_LEFT + leftOf(widths, from) - scroll.current);
    y.setValue(0);
    scale.setValue(1);
    fade.setValue(1);
    feel.lifted();
    change({ key: units[from]![member]!.key, from, to: from, over: false, widths, part });
    glide(
      [
        [y, -BAR.raise],
        [scale, BAR.raisedScale],
      ],
      BAR.fadeMs,
    );
    timers.current.frame = requestAnimationFrame(roll);
  };

  const letGo = (canceled: boolean) => {
    const h = live.current;
    if (!h) return;
    if (timers.current.frame) cancelAnimationFrame(timers.current.frame);
    letGoAt.current = Date.now();
    // Nothing reads the finger from here on; the picture stays until the lift has landed.
    live.current = null;
    if (h.over && !canceled) {
      feel.removed();
      glide(
        [
          [y, 0],
          [scale, BAR.dropScale],
          [fade, 0],
        ],
        BAR.dropMs,
      );
    } else {
      if (h.over || canceled) setHold({ ...h, over: false, to: h.from });
      const to = canceled ? h.from : h.to;
      glide(
        [
          [x, TABS_LEFT + landedLeft(h.widths, h.from, to) - scroll.current],
          [y, 0],
          [scale, 1],
        ],
        BAR.slideMs,
      );
    }
    const land = () => {
      if (!canceled && h.over) onRemove(h.key);
      else if (!canceled && h.to !== h.from) onSort(h.key, h.to);
      setHold(null);
    };
    if (still) land();
    else timers.current.end = setTimeout(land, BAR.dropMs);
  };

  const pan = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: BAR.holdMs,
    // Only a touch that starts on a lift: a slow press on All is still a press.
    hitSlop: { left: -TABS_LEFT },
    onActivate: (e) => pick(e.x, e.y),
    onUpdate: (e) => {
      if (!live.current) return;
      finger.current.x = e.x;
      finger.current.y = e.y;
      place();
    },
    onFinalize: (e) => letGo(e.canceled),
  });

  // Say what a sighted person sees: where the lift would land.
  const spoken = !hold
    ? ''
    : hold.over
      ? `Over the trash. Let go to remove ${nameOf(units, hold.key)}`
      : `${nameOf(units, hold.key)}, place ${hold.to + 1} of ${units.length}`;
  useEffect(() => {
    if (spoken) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  // Keep the lift on screen in view in the bar.
  const shown = units.findIndex((u) => u.some((l) => l.shown));
  const order = units.map(idOf).join('|');
  useEffect(() => {
    if (shown < 0) return;
    const id = setTimeout(() => {
      const widths = order.split('|').map((u) => slots.current.get(u) ?? 0);
      const view = barWidth.current - TABS_LEFT - BAR.padSide;
      if (live.current || view <= 0) return;
      const left = leftOf(widths, shown);
      if (left < scroll.current || left + widths[shown]! > scroll.current + view)
        scroller.current?.scrollTo({ x: Math.max(0, left - space.xl), animated: !still });
    }, 50);
    return () => clearTimeout(id);
  }, [order, shown, still]);

  const press = (key: string) => {
    // The web preview sends a click after a drag. A phone does not.
    if (live.current || Date.now() - letGoAt.current < BAR.dropMs) return;
    onPress(key);
  };
  const heldUnit = hold ? units[hold.from] : undefined;
  const ghost = hold && heldUnit ? (hold.over ? heldUnit.filter((l) => l.key === hold.key) : heldUnit) : [];

  return (
    <GestureDetector gesture={pan}>
      <View
        testID="lift-bar"
        onLayout={(e) => {
          barWidth.current = e.nativeEvent.layout.width;
        }}
        style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.m - 2), backgroundColor: p.page }]}
      >
        <AllOrTrash
          hold={hold ? nameOf(units, hold.key) : null}
          over={!!hold?.over}
          still={still}
          height={tab.height}
          onPress={onAll}
        />
        <ScrollView
          ref={scroller}
          horizontal
          scrollEnabled={!hold}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={(e) => {
            if (!live.current) scroll.current = e.nativeEvent.contentOffset.x;
          }}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, gap: BAR.gap }}
        >
          {units.map((unit, i) => (
            <Slot
              key={idOf(unit)}
              shift={hold ? slideOf(i, hold, hold.widths) : 0}
              moving={!!hold}
              still={still}
              grow={unit.length}
              hidden={hold?.from === i && !(hold.over && unit.length > 1)}
              onWidth={(w) => slots.current.set(idOf(unit), w)}
            >
              <LiftUnit
                lifts={unit}
                band={band}
                hole={hold?.over && hold.from === i ? hold.key : null}
                part={hold?.part}
                onPress={press}
                onAction={onAction}
              />
            </Slot>
          ))}
        </ScrollView>
        {hold ? (
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="lift-held"
            style={{
              position: 'absolute',
              top: BAR.padTop,
              left: 0,
              width: hold.over ? hold.part : hold.widths[hold.from],
              opacity: fade,
              transform: [{ translateX: x }, { translateY: y }, { scale }],
            }}
          >
            <LiftUnit lifts={ghost} band={band} lifted />
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const nameOf = (units: readonly (readonly BarLift[])[], key: string) => units.flat().find((l) => l.key === key)?.name ?? '';

/** One unit's place in the row. It slides to make room and is back at zero the moment the order changes. */
function Slot({
  shift,
  moving,
  still,
  grow,
  hidden,
  onWidth,
  children,
}: {
  shift: number;
  moving: boolean;
  still: boolean;
  grow: number;
  hidden: boolean;
  onWidth: (width: number) => void;
  children: ReactNode;
}) {
  const [dx] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    if (!moving || still) {
      dx.stopAnimation();
      dx.setValue(shift);
      return;
    }
    Animated.timing(dx, { toValue: shift, duration: BAR.slideMs, easing: ease, useNativeDriver: false }).start();
  }, [dx, shift, moving, still]);
  return (
    <Animated.View
      onLayout={(e) => onWidth(e.nativeEvent.layout.width)}
      style={{ flexGrow: grow, flexShrink: 0, opacity: hidden ? 0 : 1, transform: [{ translateX: dx }] }}
    >
      {children}
    </Animated.View>
  );
}

/** All lifts. While a lift is held, a trash can in the same spot and size, so nothing moves. */
function AllOrTrash({
  hold,
  over,
  still,
  height,
  onPress,
}: {
  hold: string | null;
  over: boolean;
  still: boolean;
  height: number;
  onPress: () => void;
}) {
  const p = usePalette();
  const [can] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(1));
  const held = hold !== null;
  useEffect(() => {
    const to = held ? 1 : 0;
    if (still) can.setValue(to);
    else Animated.timing(can, { toValue: to, duration: BAR.fadeMs, easing: ease, useNativeDriver: false }).start();
  }, [can, held, still]);
  useEffect(() => {
    const to = over ? BAR.canScale : 1;
    if (still) grow.setValue(to);
    else Animated.timing(grow, { toValue: to, duration: BAR.fadeMs, easing: ease, useNativeDriver: false }).start();
  }, [grow, over, still]);
  const face = {
    ...StyleSheet.absoluteFill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: space.xs,
    borderRadius: radius.m,
  };
  return (
    <Pressable
      onPress={held ? undefined : onPress}
      testID="workout-all"
      accessibilityRole="button"
      accessibilityLabel={held ? `Remove ${hold}, trash` : 'All lifts'}
      style={{ width: size.allLifts, height, marginRight: BAR.gap }}
    >
      <Animated.View style={[face, { opacity: can.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Icon icon={AllLiftsIcon} />
        <Text variant="tabLabel" maxFontSizeMultiplier={MAX_TAB_SCALE} numberOfLines={1}>
          All
        </Text>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        testID={held ? 'lift-trash' : undefined}
        style={[
          face,
          {
            opacity: can,
            transform: [{ scale: grow }],
            backgroundColor: over ? p.ink : 'transparent',
            borderWidth: 1,
            borderColor: over ? p.ink : p.hairline,
          },
        ]}
      >
        <TrashCan open={over} color={over ? 'onInk' : 'ink'} />
        {over ? (
          <Text variant="tabLabel" tone="onInk" maxFontSizeMultiplier={1} numberOfLines={1}>
            Remove
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: BAR.padTop, paddingHorizontal: BAR.padSide, zIndex: 10 },
});
