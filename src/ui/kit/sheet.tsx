import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View as Box,
  type HostInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, XStack, YStack } from 'tamagui';

import { usePalette } from '../theme';
import { motion, radius, size, space } from '../tokens';
import { useReduceMotion } from '../useReduceMotion';
import { IconButton } from './controls';
import { CloseIcon } from './icons';
import { Icon, Text } from './index';

/**
 * A sheet over the bottom of a screen. It is drawn inside the screen, not as a
 * system modal, so another screen can open on top of it and come back to it.
 * Closes with its X, a tap outside, or VoiceOver's escape. Long ones scroll;
 * `footer` stays in place.
 */
export function Sheet({
  title,
  detail,
  onClose,
  children,
  footer,
  testID,
}: {
  title: string;
  detail?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  testID?: string;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const heading = useRef<HostInstance>(null);
  // VoiceOver goes into the sheet, not on reading the screen behind it.
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const id = setTimeout(() => {
      if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
    }, 100);
    return () => clearTimeout(id);
  }, []);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[StyleSheet.absoluteFill, { backgroundColor: p.dim, justifyContent: 'flex-end', zIndex: 20 }]}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        importantForAccessibility="no"
        testID="sheet-outside"
      />
      <YStack
        testID={testID}
        maxHeight="92%"
        flexShrink={1}
        backgroundColor="sheet"
        borderTopLeftRadius="sheet"
        borderTopRightRadius="sheet"
        paddingTop="m"
        paddingBottom={Math.max(insets.bottom, space.m) + space.s}
        gap="m"
      >
        <YStack paddingHorizontal="m" gap="xs">
          <XStack alignItems="center" gap="s">
            <View ref={heading as never} flex={1} accessible role="heading" aria-label={title}>
              <Text variant="title">{title}</Text>
            </View>
            <IconButton icon={CloseIcon} label="Close" onPress={onClose} testID="sheet-close" />
          </XStack>
          {detail ? <Text variant="meta">{detail}</Text> : null}
        </YStack>
        {children ? (
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={{ paddingHorizontal: space.m }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : null}
        {footer ? (
          <YStack paddingHorizontal="m" gap="s">
            {footer}
          </YStack>
        ) : null}
      </YStack>
    </KeyboardAvoidingView>
  );
}

/** One choice on a sheet: a name, what it does, and an icon at the end. The whole row taps. */
export function SheetRow({
  label,
  detail,
  icon,
  note,
  first,
  onPress,
  testID,
}: {
  label: string;
  detail?: string;
  icon?: LucideIcon;
  /** A short muted word before the icon: "2 left". */
  note?: string;
  first?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[label, note, detail].filter(Boolean).join('. ')}
      style={({ pressed }) => ({
        minHeight: detail ? size.sheetRow : size.row,
        paddingVertical: space.s,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: p.hairline,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <YStack flex={1} gap="hair">
        <Text variant="strong" textAlign="left">
          {label}
        </Text>
        {detail ? (
          <Text variant="meta" textAlign="left">
            {detail}
          </Text>
        ) : null}
      </YStack>
      {note ? <Text variant="meta">{note}</Text> : null}
      {icon ? <Icon icon={icon} color="muted" small /> : null}
    </Pressable>
  );
}

/** A drag of the grabber this far down, or this fast, closes the sheet. Less springs back. */
const DRAG_CLOSES = { points: 80, speed: 0.8 };

/**
 * A whole route drawn as a sheet: the dimmed screen behind it, and its content on the sheet colour at the bottom, as
 * wide as the screen, with a grabber. The route is a transparent screen over the one before it. iOS's own sheet is not
 * used for these: at a low height it floats in from the sides and leaves a strip under the main button.
 * Closes with a tap outside, a drag of the grabber, or VoiceOver's escape. The content brings its own title and X,
 * and keeps the iPhone's bottom inset free itself. Long content scrolls.
 */
export function SheetFrame({
  children,
  onClose,
  dim = true,
  covered = false,
}: {
  children: ReactNode;
  onClose: () => void;
  /** False on a sheet opened from a sheet: the one below has dimmed the screen already. */
  dim?: boolean;
  /** Another sheet is open over this one. It is kept, out of sight, to come back to. */
  covered?: boolean;
}) {
  const p = usePalette();
  const reduceMotion = useReduceMotion();
  const { height } = useWindowDimensions();
  const useNativeDriver = Platform.OS !== 'web';
  // The sheet comes up from under the screen. With Reduce Motion it is there at once, and the screen's own fade shows it.
  const y = useState(() => new Animated.Value(reduceMotion ? 0 : height))[0];
  useEffect(() => {
    Animated.timing(y, {
      toValue: 0,
      duration: reduceMotion ? 0 : motion.sheetMs,
      easing: Easing.bezier(...motion.sheetEase),
      useNativeDriver,
    }).start();
    // Reduce Motion is only known a moment after the sheet opens. Then this runs again and ends the move at once.
  }, [y, reduceMotion, useNativeDriver]);

  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_e, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > DRAG_CLOSES.points || g.vy > DRAG_CLOSES.speed) return onClose();
          Animated.timing(y, { toValue: 0, duration: motion.fadeMs, easing: Easing.out(Easing.ease), useNativeDriver }).start();
        },
        onPanResponderTerminate: () => y.setValue(0),
      }),
    [onClose, useNativeDriver, y],
  );

  return (
    <Box
      style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', backgroundColor: dim ? p.dim : 'transparent' }]}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        // VoiceOver has the X and its escape. A browser makes this a button all the same, and a button has a name.
        accessible={false}
        importantForAccessibility="no"
        accessibilityLabel="Close"
        testID="sheet-outside"
      />
      <Animated.View
        pointerEvents={covered ? 'none' : 'auto'}
        style={{
          maxHeight: '92%',
          flexShrink: 1,
          backgroundColor: p.sheet,
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          overflow: 'hidden',
          opacity: covered ? 0 : 1,
          transform: [{ translateY: y }],
        }}
      >
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ backgroundColor: p.sheet }}
        >
          {children}
        </ScrollView>
        {/* Over the top of the content, which leaves this strip free. Taller than it looks, for a thumb. */}
        <Box
          {...drag.panHandlers}
          testID="sheet-grabber"
          style={{ position: 'absolute', top: 0, left: '25%', right: '25%', height: space.l, alignItems: 'center' }}
        >
          <Box
            style={{
              marginTop: space.s,
              width: size.grabberWidth,
              height: size.grabberHeight,
              borderRadius: size.grabberHeight / 2,
              backgroundColor: p.track,
            }}
          />
        </Box>
      </Animated.View>
    </Box>
  );
}
