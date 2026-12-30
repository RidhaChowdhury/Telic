import { useState, type ReactNode } from 'react';
import { Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { radius, size, space, type, usePalette } from './theme';

// iOS drops a single-line input's text below centre when the style sets a line height.
const inputType = { ...type.body, lineHeight: undefined };

/**
 * Number input that keeps its own text while editing and commits on blur or
 * submit, so typing "7" on the way to "75" never saves a 7.
 */
export function NumberField({
  value,
  onCommit,
  placeholder,
  suffix,
  decimals = 0,
  width = 90,
  accessibilityLabel,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  placeholder?: string;
  suffix?: string;
  decimals?: number;
  width?: number;
  accessibilityLabel?: string;
}) {
  const p = usePalette();
  const show = (v: number | null) =>
    v === null ? '' : decimals > 0 ? String(Math.round(v * 10 ** decimals) / 10 ** decimals) : String(Math.round(v));
  const [text, setText] = useState(show(value));
  // Follow outside changes to value without an effect (React's "adjust state while rendering" pattern).
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(show(value));
  }
  const keyboard: KeyboardTypeOptions = decimals > 0 ? 'decimal-pad' : 'number-pad';
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    onCommit(text.trim() === '' || !Number.isFinite(n) ? null : n);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType={keyboard}
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={p.muted}
        accessibilityLabel={accessibilityLabel}
        style={[
          inputType,
          {
            fontWeight: type.bodyStrong.fontWeight,
            width,
            color: p.ink,
            borderWidth: 1,
            borderColor: p.hairline,
            borderRadius: radius.m,
            backgroundColor: p.lift,
            minHeight: size.tap,
            paddingVertical: space.s,
            paddingHorizontal: space.gap,
            textAlign: 'right',
          },
        ]}
      />
      {suffix ? <Text style={[type.small, { color: p.muted }]}>{suffix}</Text> : null}
    </View>
  );
}

export function TextField({
  value,
  onChangeText,
  placeholder,
  onSubmit,
  autoFocus,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
}) {
  const p = usePalette();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={p.muted}
      onSubmitEditing={onSubmit}
      returnKeyType={onSubmit ? 'search' : 'done'}
      autoFocus={autoFocus}
      autoCorrect={false}
      style={[
        inputType,
        {
          color: p.ink,
          borderWidth: 1,
          borderColor: p.hairline,
          borderRadius: radius.m,
          minHeight: size.tap,
          paddingVertical: space.gap,
          paddingHorizontal: space.gap,
          backgroundColor: p.lift,
        },
      ]}
    />
  );
}

/** Label on the left, control on the right. */
export function FieldRow({ label, detail, children }: { label: string; detail?: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.m,
        paddingVertical: space.xs,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: p.ink }]}>{label}</Text>
        {detail ? <Text style={[type.small, { color: p.muted }]}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}
