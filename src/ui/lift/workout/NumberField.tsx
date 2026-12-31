import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { TextInput, useWindowDimensions, type TextInputInstance } from 'react-native';

import { usePalette } from '@/ui/theme';
import { size, space, type } from '@/ui/tokens';

import { MAX_SCALE, readoutFont } from './dial';
import { began, ended, type Editing } from './settle';

export interface NumberFieldRef {
  readonly focus: () => void;
  /** What it says now, saved or not. Null when it says nothing. */
  readonly read: () => number | null;
  /** Says this, in place of what was typed. */
  readonly show: (n: number) => void;
}

const written = (v: number | null) => (v === null ? '' : String(Math.round(v * 100) / 100));

/** A large number that can be typed. It saves when it loses the cursor, and an action that needs it waits for that (`settle`). */
export function NumberField({
  ref,
  label,
  value,
  passing,
  onChange,
  max,
  whole,
  small,
  testID,
}: {
  ref?: Ref<NumberFieldRef>;
  /** Spoken: "Weight", "Reps". */
  label: string;
  value: number | null;
  /** A number that goes by while the dial turns. Not saved yet. */
  passing?: number | null;
  onChange: (v: number) => void;
  max: number;
  /** Whole numbers only. */
  whole?: boolean;
  /** The second number of a panel: there is one large one, the weight. */
  small?: boolean;
  testID: string;
}) {
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const [text, setText] = useState(written(value));
  const [known, setKnown] = useState(value);
  if (known !== value) {
    setKnown(value);
    setText(written(value));
  }

  const read = () => {
    const n = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(n)) return null;
    return Math.min(max, Math.max(0, whole ? Math.round(n) : Math.round(n * 100) / 100));
  };
  const save = () => {
    const n = read();
    // An empty field goes back to what it was: nobody clears a weight on purpose.
    setText(written(n ?? value));
    if (n !== null && n !== value) onChange(n);
  };

  const input = useRef<TextInputInstance>(null);
  const saving = useRef(save);
  useLayoutEffect(() => {
    saving.current = save;
  });
  const editing = useRef<Editing | null>(null);
  const stop = () => {
    const e = editing.current;
    editing.current = null;
    saving.current();
    if (e) ended(e);
  };
  const start = () => {
    editing.current ??= { stop: () => input.current?.blur(), save: () => saving.current() };
    began(editing.current);
  };
  // The set can go while its number is typed. iOS does not send the last blur then.
  useEffect(
    () => () => {
      const e = editing.current;
      if (!e) return;
      saving.current();
      ended(e);
    },
    [],
  );
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), read, show: (n) => setText(written(n)) }));

  const said = passing === null || passing === undefined ? text : written(passing);
  const font = small ? type.largeTitle : readoutFont(said, width, fontScale);
  return (
    <TextInput
      ref={input}
      value={said}
      onChangeText={setText}
      onFocus={start}
      onBlur={stop}
      keyboardType={whole ? 'number-pad' : 'decimal-pad'}
      returnKeyType="done"
      selectTextOnFocus
      maxLength={7}
      maxFontSizeMultiplier={MAX_SCALE}
      placeholder="–"
      placeholderTextColor={p.muted}
      accessibilityLabel={label}
      testID={testID}
      style={{
        flex: small ? undefined : 1,
        alignSelf: small ? 'stretch' : undefined,
        minWidth: size.tap,
        minHeight: small ? size.tap : size.button + space.s,
        padding: 0,
        textAlign: 'center',
        color: p.ink,
        fontFamily: font.fontFamily,
        fontSize: font.fontSize,
        fontWeight: font.fontWeight,
        letterSpacing: font.letterSpacing,
        fontVariant: [...font.fontVariant],
      }}
    />
  );
}
