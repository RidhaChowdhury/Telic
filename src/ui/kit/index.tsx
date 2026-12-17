/**
 * Telic's UI kit: the only place that imports the UI library (Tamagui) and the
 * icon set (Lucide). Screens build from these pieces, so a library swap means
 * rewriting this folder, not the app. Every value comes from tokens.ts.
 */
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { styled, Text as TText, useTheme, View, XStack, YStack, type TextProps } from 'tamagui';

import { size, type } from '../tokens';
import { ChevronRight } from './icons';

export { TamaguiProvider } from 'tamagui';
export { XStack as Row, YStack as Column };
export * from './icons';

export const Card = styled(YStack, {
  backgroundColor: 'card',
  borderRadius: 'l',
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: 'hairline',
  padding: 'm',
  gap: 's',
});

export const Section = styled(YStack, { gap: 's' });

const TEXT = {
  title: { fontSize: type.title.fontSize, fontWeight: type.title.fontWeight, letterSpacing: type.title.letterSpacing },
  label: { fontSize: type.h2.fontSize, fontWeight: type.h2.fontWeight, letterSpacing: type.h2.letterSpacing, textTransform: 'uppercase' },
  body: { fontSize: type.body.fontSize, lineHeight: type.body.lineHeight },
  strong: { fontSize: type.bodyStrong.fontSize, lineHeight: type.bodyStrong.lineHeight, fontWeight: type.bodyStrong.fontWeight },
  small: { fontSize: type.small.fontSize, lineHeight: type.small.lineHeight },
  value: { fontSize: type.value.fontSize, fontWeight: type.value.fontWeight },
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

/** Section heading in the app's small caps style. */
export function Label({ children }: { children: ReactNode }) {
  return (
    // Tamagui takes the web-standard `role` (mapped on iOS too), not accessibilityRole.
    <Text variant="label" role="heading">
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

