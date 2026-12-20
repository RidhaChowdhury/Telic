/**
 * Telic's UI kit: the only place that imports the UI library (Tamagui) and the
 * icon set (Lucide). Screens build from these pieces, so a library swap means
 * rewriting this folder, not the app. Every value comes from tokens.ts.
 */
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { styled, Text as TText, useTheme, View, XStack, YStack, type TextProps } from 'tamagui';

import { size, type } from '../tokens';
import { ChevronRight } from './icons';

export { TamaguiProvider } from 'tamagui';
export { XStack as Row, YStack as Column };
export * from './icons';

export const Card = styled(YStack, {
  backgroundColor: 'card',
  borderRadius: 'card',
  padding: 'm',
  gap: 's',
});

export const Section = styled(YStack, { gap: 's' });

const TEXT = {
  // Every variant states its line height and letter spacing, so nothing falls back to font-token defaults.
  largeTitle: {
    fontSize: type.largeTitle.fontSize,
    lineHeight: type.largeTitle.lineHeight,
    fontWeight: type.largeTitle.fontWeight,
    letterSpacing: type.largeTitle.letterSpacing,
  },
  title: {
    fontSize: type.title.fontSize,
    lineHeight: type.title.lineHeight,
    fontWeight: type.title.fontWeight,
    letterSpacing: type.title.letterSpacing,
  },
  label: { fontSize: type.h2.fontSize, lineHeight: type.h2.lineHeight, fontWeight: type.h2.fontWeight, letterSpacing: 0 },
  body: { fontSize: type.body.fontSize, lineHeight: type.body.lineHeight, letterSpacing: 0 },
  strong: {
    fontSize: type.bodyStrong.fontSize,
    lineHeight: type.bodyStrong.lineHeight,
    fontWeight: type.bodyStrong.fontWeight,
    letterSpacing: 0,
  },
  small: { fontSize: type.small.fontSize, lineHeight: type.small.lineHeight, letterSpacing: 0 },
  value: {
    fontSize: type.value.fontSize,
    lineHeight: type.value.lineHeight,
    fontWeight: type.value.fontWeight,
    letterSpacing: 0,
  },
} as const;

export type TextVariant = keyof typeof TEXT;

/** Text in one of the type styles from tokens.ts. Labels default to muted. */
export function Text({
  variant = 'body',
  tone,
  ...rest
}: Omit<TextProps, 'color'> & { variant?: TextVariant; tone?: 'ink' | 'muted' }) {
  const color = tone ?? (variant === 'label' ? 'muted' : 'ink');
  return <TText fontFamily="body" color={color} {...TEXT[variant]} {...rest} />;
}

export const Hairline = styled(View, { height: StyleSheet.hairlineWidth, backgroundColor: 'hairline' });

/** Section or card heading: small, semibold, sentence case. */
export function Label({ children }: { children: ReactNode }) {
  return (
    <Text variant="label" accessibilityRole="header">
      {children}
    </Text>
  );
}

export type IconComponent = LucideIcon;
type ThemeColor = 'ink' | 'muted' | 'page' | 'push' | 'maintain' | 'recover';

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
  return (
    <Glyph
      color={t[color]?.val as string}
      size={small ? size.iconSmall : size.icon}
      strokeWidth={2}
      accessible={!!label}
      accessibilityLabel={label}
    />
  );
}

/**
 * One tappable row in a grouped list: icon, label, optional detail and value,
 * and a chevron when it opens another screen. At least 44 points tall.
 */
export function ListRow({
  icon,
  label,
  detail,
  value,
  onPress,
  chevron,
  last,
  trailing,
}: {
  icon?: LucideIcon;
  label: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  last?: boolean;
  trailing?: ReactNode;
}) {
  const body = (
    <XStack
      minHeight={size.tap}
      alignItems="center"
      gap="m"
      paddingVertical="s"
      borderBottomWidth={last ? 0 : StyleSheet.hairlineWidth}
      borderBottomColor="hairline"
    >
      {icon && <Icon icon={icon} color="muted" />}
      <YStack flex={1} gap={2}>
        <Text>{label}</Text>
        {detail ? (
          <Text variant="small" tone="muted">
            {detail}
          </Text>
        ) : null}
      </YStack>
      {value ? <Text variant="strong">{value}</Text> : null}
      {trailing}
      {chevron && <Icon icon={ChevronRight} color="muted" small />}
    </XStack>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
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
    <YStack gap={2}>
      {eyebrow ? (
        <Text variant="small" tone="muted">
          {eyebrow}
        </Text>
      ) : null}
      <Text variant="largeTitle" accessibilityRole="header">
        {title}
      </Text>
    </YStack>
  );
}

/** Full-width button. Primary is ink on paper; secondary is an outline. At least 44 points tall. */
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  testID,
  icon,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
  testID?: string;
  icon?: LucideIcon;
}) {
  const t = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={title}
      style={({ pressed }) => ({
        minHeight: size.tap + 4,
        paddingHorizontal: 16,
        borderRadius: 12,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? (t.ink?.val as string) : 'transparent',
        borderWidth: primary ? 0 : 1.5,
        borderColor: t.hairline?.val as string,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      {icon ? <Icon icon={icon} color={primary ? 'page' : 'ink'} small /> : null}
      <TText
        fontFamily="body"
        fontSize={type.bodyStrong.fontSize}
        lineHeight={type.bodyStrong.lineHeight}
        fontWeight="600"
        letterSpacing={0}
        color={primary ? 'page' : 'ink'}
      >
        {title}
      </TText>
    </Pressable>
  );
}

/** iOS-style segmented control. Each segment is its own button for VoiceOver and tests. */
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
    <XStack backgroundColor="track" borderRadius="m" padding={2} testID={testID}>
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
              minHeight: size.tap - 6,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              backgroundColor: on ? (t.card?.val as string) : 'transparent',
            }}
          >
            <TText
              fontFamily="body"
              fontSize={type.small.fontSize + 1}
              lineHeight={type.small.lineHeight}
              fontWeight="600"
              letterSpacing={0}
              color={on ? 'ink' : 'muted'}
            >
              {o.label}
            </TText>
          </Pressable>
        );
      })}
    </XStack>
  );
}

/** The band as a filled pill with its name: colour never appears without the word. */
export function BandPill({ band, label }: { band: 'push' | 'maintain' | 'recover'; label: string }) {
  return (
    <View backgroundColor={band} borderRadius="pill" paddingHorizontal={10} paddingVertical={3}>
      <TText fontFamily="body" fontSize={12} lineHeight={16} fontWeight="700" letterSpacing={0} color="page">
        {label}
      </TText>
    </View>
  );
}
