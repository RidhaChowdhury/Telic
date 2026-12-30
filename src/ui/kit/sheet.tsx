import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type HostInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, XStack, YStack } from 'tamagui';

import { usePalette } from '../theme';
import { size, space } from '../tokens';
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
