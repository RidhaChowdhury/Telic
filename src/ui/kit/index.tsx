/**
 * Telic's UI kit: the only place that imports the UI library (Tamagui) and the
 * icon set (Lucide). Screens build from these pieces, so a library swap means
 * rewriting this folder, not the app. Every value comes from tokens.ts.
 */
import type { LucideIcon } from 'lucide-react-native';
import { useContext, type ReactNode } from 'react';
import { Platform, Pressable } from 'react-native';
import { styled, Text as TText, useTheme, View, XStack, YStack, type TextProps } from 'tamagui';

import type { Band } from '@/domain/types';

import { radius, size, space } from '../tokens';
import { ChevronRight } from './icons';
import { OnBandBlock } from './onBandBlock';
import { FAMILY, TEXT, type TextVariant } from './text';

export { TamaguiProvider } from 'tamagui';
export { XStack as Row, YStack as Column };
export * from './icons';
export { AddButton } from './addButton';
export { Chip, ChipRow } from './chip';
export { coachCall, type CoachCall } from './coachCall';
export { Field, IconButton, Stepper, Toggle, ToggleRow } from './controls';
export type { Running } from './dock';
export { useFontsReady } from './fonts';
export { Keypad, type KeypadKey } from './keypad';
export { closeSheet } from './leave';
export { StateLine, UndoNote } from './notes';
export { Sheet, SheetFrame, SheetRow } from './sheet';
export { TabBar, type Tab } from './tabBar';
export { TrashCan } from './trashCan';
export { BandBlock, ProgressSegments, Reading, RecoveryScale, StatTile } from './parts';

/** The default block: a flat tonal panel, no border, no shadow. */
export const Card = styled(YStack, {
  backgroundColor: 'tone',
  borderRadius: 'card',
  padding: 'm',
  gap: 's',
});

export const Section = styled(YStack, { gap: 's' });

export { TEXT, type TextVariant };

/**
 * Text in one of the type styles from tokens.ts. Ink unless told otherwise; `meta`
 * defaults to muted. On a BandBlock everything is ink, because muted is too faint there.
 */
export function Text({
  variant = 'body',
  tone,
  ...rest
}: Omit<TextProps, 'color'> & { variant?: TextVariant; tone?: 'ink' | 'muted' | 'onInk' | 'onBand' }) {
  const onBandBlock = useContext(OnBandBlock);
  const wanted = tone ?? (variant === 'meta' ? 'muted' : 'ink');
  const color = onBandBlock && wanted === 'muted' ? 'ink' : wanted;
  return <TText fontFamily={FAMILY} color={color} {...TEXT[variant]} {...rest} />;
}

export const Hairline = styled(View, { height: 1, backgroundColor: 'hairline' });

/** Section or card heading: small, semibold, sentence case. */
export function Label({ children }: { children: ReactNode }) {
  return (
    // Tamagui takes the web-standard `role` (mapped on iOS too), not accessibilityRole.
    <Text variant="label" role="heading">
      {children}
    </Text>
  );
}

export type IconComponent = LucideIcon;
type ThemeColor = 'ink' | 'muted' | 'page' | 'onInk' | 'push' | 'maintain' | 'recover';

/** A Lucide icon in a theme colour. Decorative unless given a label. */
export function Icon({
  icon: Glyph,
  color = 'ink',
  small,
  label,
}: {
  icon: LucideIcon;
  color?: ThemeColor;
  small?: boolean;
  label?: string;
}) {
  const t = useTheme();
  // On web react-native-svg hands props straight to <svg>, where `accessible` is not an
  // attribute (React warns). Decorative icons get no a11y props; labelled ones use ARIA there.
  const a11y = !label
    ? null
    : Platform.OS === 'web'
      ? { role: 'img' as const, 'aria-label': label }
      : { accessible: true, accessibilityLabel: label };
  return <Glyph color={t[color]?.val as string} size={small ? size.iconSmall : size.icon} strokeWidth={2} {...a11y} />;
}

/**
 * One tappable row in a grouped list: icon, label, optional detail and value,
 * and a chevron when it opens another screen. `lead` is a short muted key in a
 * fixed column ("Run"), `note` a muted line at the end.
 */
export function ListRow({
  icon,
  lead,
  label,
  detail,
  value,
  note,
  onPress,
  chevron,
  last,
  trailing,
  testID,
}: {
  icon?: LucideIcon;
  lead?: string;
  label: string;
  detail?: string;
  value?: string;
  note?: string;
  onPress?: () => void;
  chevron?: boolean;
  last?: boolean;
  trailing?: ReactNode;
  testID?: string;
}) {
  const body = (
    <XStack
      minHeight={detail ? size.rowTall : size.row}
      alignItems="center"
      testID={onPress ? undefined : testID}
      gap={lead ? 'gap' : 'm'}
      paddingVertical="s"
      borderBottomWidth={last ? 0 : 1}
      borderBottomColor="hairline"
    >
      {icon && <Icon icon={icon} color="muted" />}
      {lead ? (
        <Text variant="meta" minWidth={size.rowKey}>
          {lead}
        </Text>
      ) : null}
      <YStack flex={1} gap="hair">
        <Text variant="rowTitle" textAlign="left">
          {label}
        </Text>
        {detail ? (
          <Text variant="small" tone="muted" textAlign="left">
            {detail}
          </Text>
        ) : null}
      </YStack>
      {value ? <Text variant="strong">{value}</Text> : null}
      {note ? (
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      ) : null}
      {trailing}
      {chevron && <Icon icon={ChevronRight} color="muted" small />}
    </XStack>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  );
}

/** A tab's title block: optional small line (the date) above a large title. */
export function PageTitle({ title, eyebrow }: { title: string; eyebrow?: string }) {
  return (
    <YStack gap="hair">
      {eyebrow ? (
        <Text variant="small" tone="muted">
          {eyebrow}
        </Text>
      ) : null}
      <Text variant="largeTitle" role="heading">
        {title}
      </Text>
    </YStack>
  );
}

/**
 * Full-width button. `primary` is an ink fill, with an optional small `note` on
 * the right ("Bench first"). `secondary` is an ink outline, for the page.
 * `quiet` is the secondary button for a tone block. `compact` makes a primary
 * the height of the others, for two buttons side by side. `big` is the main
 * button in a workout or on a hold, where hands are less sure.
 */
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  testID,
  icon,
  note,
  compact,
  big,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
  testID?: string;
  icon?: LucideIcon;
  note?: string;
  compact?: boolean;
  big?: boolean;
}) {
  const t = useTheme();
  const primary = kind === 'primary';
  const tall = primary && !compact;
  const tone = primary ? 'onInk' : 'ink';
  const fill = { primary: t.ink?.val as string, secondary: 'transparent', quiet: t.lift?.val as string }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={note ? `${title}. ${note}` : title}
      style={({ pressed }) => ({
        minHeight: tall ? (big ? size.buttonBig : size.button) : size.tap,
        paddingHorizontal: space.m,
        paddingVertical: space.s,
        borderRadius: tall ? radius.card : compact ? radius.l : radius.m,
        flexDirection: 'row',
        gap: space.s,
        alignItems: 'center',
        justifyContent: note ? 'space-between' : 'center',
        backgroundColor: fill,
        borderWidth: primary ? 0 : 1,
        borderColor: (kind === 'quiet' ? t.hairline?.val : t.ink?.val) as string,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <XStack gap="s" alignItems="center" flexShrink={1}>
        {icon ? <Icon icon={icon} color={tone} small /> : null}
        <Text variant="strong" tone={tone} flexShrink={1}>
          {title}
        </Text>
      </XStack>
      {note ? (
        <Text variant="small" tone={tone}>
          {note}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** One of a few. Each segment is its own button for VoiceOver and tests. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <XStack backgroundColor="tone" borderWidth={1} borderColor="hairline" borderRadius="m" testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              flex: 1,
              minHeight: size.tap,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.m - 1,
              backgroundColor: on ? (t.ink?.val as string) : 'transparent',
            }}
          >
            <Text variant="label" tone={on ? 'onInk' : 'muted'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </XStack>
  );
}

/** The band as a filled pill with its name: colour never appears without the word. */
export function BandPill({ band, label }: { band: Band; label: string }) {
  return (
    <View backgroundColor={band} borderRadius="pill" minHeight={size.pill} paddingHorizontal="gap" justifyContent="center">
      <Text variant="label" tone="onBand">
        {label}
      </Text>
    </View>
  );
}
