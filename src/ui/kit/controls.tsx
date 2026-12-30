import type { LucideIcon } from 'lucide-react-native';
import { useState, type Ref } from 'react';
import { Pressable, Switch, TextInput, type TextInputInstance } from 'react-native';
import { useTheme, View, XStack, YStack } from 'tamagui';

import { usePalette } from '../theme';
import { radius, size, space, type } from '../tokens';
import { Icon, Text } from './index';
import { CloseIcon, MinusIcon, AddIcon, SearchIcon } from './icons';

/** An icon alone. Always needs a label, and is always at least 44 points. */
export function IconButton({
  icon,
  label,
  onPress,
  color = 'ink',
  disabled,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: 'ink' | 'muted';
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size.tap,
        height: size.tap,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.3 : pressed ? 0.5 : 1,
      })}
    >
      <Icon icon={icon} color={color} />
    </Pressable>
  );
}

/** An on/off switch in ink. Apple's default is green, which here would read as the day's band. */
export function Toggle({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
  testID?: string;
}) {
  const p = usePalette();
  const thumb = value ? p.onInk : p.muted;
  // The web preview takes the "on" thumb from its own prop.
  const web = { activeThumbColor: thumb };
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      trackColor={{ false: p.track, true: p.ink }}
      thumbColor={thumb}
      ios_backgroundColor={p.track}
      accessibilityLabel={label}
      testID={testID}
      {...web}
    />
  );
}

/** A setting that is on or off. The whole row is 48 points tall. */
export function ToggleRow({
  label,
  detail,
  value,
  onChange,
  testID,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (on: boolean) => void;
  testID?: string;
}) {
  return (
    <XStack minHeight={size.row} alignItems="center" gap="m">
      <YStack flex={1} gap="hair">
        <Text>{label}</Text>
        {detail ? (
          <Text variant="small" tone="muted">
            {detail}
          </Text>
        ) : null}
      </YStack>
      <Toggle value={value} onChange={onChange} label={label} testID={testID} />
    </XStack>
  );
}

const show = (v: number | null) => (v === null ? '' : String(Math.round(v * 100) / 100));

/**
 * A number with minus and plus, which can also be typed. `large` is for the
 * current set. The test ids are `<testID>-minus`, `<testID>` and `<testID>-plus`.
 */
export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  format,
  large,
  inputRef,
  testID,
}: {
  /** Read by VoiceOver: "Weight", "Reps". */
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  /** Shows something other than the number (3:00). Turns typing off. */
  format?: (v: number) => string;
  large?: boolean;
  /** The number field, so a screen can put the cursor in it. */
  inputRef?: Ref<TextInputInstance>;
  testID?: string;
}) {
  const t = useTheme();
  const [text, setText] = useState(show(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(show(value));
  }
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    const next = text.trim() === '' || !Number.isFinite(n) ? null : clamp(n);
    if (next === null && value !== null) setText(show(value));
    else if (next !== value) onChange(next);
  };
  const side = large ? size.control : size.tap;
  const button = (icon: LucideIcon, delta: number, name: string, id: string) => {
    const off = value !== null && (delta < 0 ? value <= min : value >= max);
    return (
      <Pressable
        onPress={() => onChange(clamp((value ?? 0) + delta))}
        disabled={off}
        testID={testID ? `${testID}-${id}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${name} ${label.toLowerCase()}`}
        style={({ pressed }) => ({
          width: side,
          height: side,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: t.hairline?.val as string,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.lift?.val as string,
          opacity: off ? 0.4 : pressed ? 0.6 : 1,
        })}
      >
        <Icon icon={icon} />
      </Pressable>
    );
  };
  const font = large ? type.largeTitle : type.bodyStrong;
  const style = {
    flex: 1,
    minWidth: size.tap,
    minHeight: side,
    textAlign: 'center' as const,
    color: t.ink?.val as string,
    fontFamily: font.fontFamily,
    fontSize: font.fontSize,
    fontWeight: font.fontWeight,
    letterSpacing: font.letterSpacing,
    fontVariant: font.fontVariant,
    padding: 0,
  };
  return (
    <XStack alignItems="center" gap="xs">
      {button(MinusIcon, -step, 'Decrease', 'minus')}
      {format ? (
        <View flex={1} minWidth={size.tap} alignItems="center">
          <Text variant={large ? 'largeTitle' : 'strong'} testID={testID}>
            {value === null ? '–' : format(value)}
          </Text>
        </View>
      ) : (
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType={Number.isInteger(step) && step < 5 ? 'number-pad' : 'decimal-pad'}
          returnKeyType="done"
          selectTextOnFocus
          placeholder="–"
          placeholderTextColor={t.muted?.val as string}
          accessibilityLabel={label}
          testID={testID}
          style={style}
        />
      )}
      {button(AddIcon, step, 'Increase', 'plus')}
    </XStack>
  );
}

/** Text in a box: names and search. */
export function Field({
  value,
  onChangeText,
  placeholder,
  label,
  search,
  multiline,
  autoFocus,
  onSubmit,
  testID,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  label: string;
  /** Adds the magnifier and a clear button. */
  search?: boolean;
  /** Several lines, for a note. */
  multiline?: boolean;
  autoFocus?: boolean;
  onSubmit?: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <XStack
      backgroundColor="lift"
      borderWidth={1}
      borderColor="hairline"
      borderRadius="m"
      alignItems="center"
      paddingLeft="m"
      minHeight={size.tap}
    >
      {search ? <Icon icon={SearchIcon} color="muted" small /> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.muted?.val as string}
        accessibilityLabel={label}
        autoFocus={autoFocus}
        autoCorrect={!!multiline}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        returnKeyType={multiline ? 'default' : search ? 'search' : 'done'}
        onSubmitEditing={onSubmit}
        testID={testID}
        style={{
          flex: 1,
          minHeight: multiline ? size.tap * 2 : size.tap,
          paddingVertical: multiline ? space.s : 0,
          paddingHorizontal: space.s,
          color: t.ink?.val as string,
          fontFamily: type.body.fontFamily,
          fontSize: type.body.fontSize,
          fontWeight: type.body.fontWeight,
          fontVariant: type.body.fontVariant,
        }}
      />
      {search && value ? (
        <IconButton icon={CloseIcon} label="Clear search" color="muted" onPress={() => onChangeText('')} />
      ) : null}
    </XStack>
  );
}
