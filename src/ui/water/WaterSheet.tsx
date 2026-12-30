import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  addTitle,
  amountOf,
  canAdd,
  ML_PER_OZ,
  ofTarget,
  spokenAmount,
  startAmount,
  stepAmount,
  switchUnit,
  typeAmount,
  typed,
  type WaterAmount,
  type WaterUnit,
} from '@/domain/water';
import { useWater } from '@/state/useWater';
import { feel } from '@/ui/feel';
import {
  AddIcon,
  BackIcon,
  Button,
  CloseIcon,
  Column,
  Icon,
  IconButton,
  Keypad,
  MinusIcon,
  Row,
  Segmented,
  Text,
  type IconComponent,
  type KeypadKey,
} from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size, space, type } from '@/ui/tokens';

import { press } from './keys';
import { useCloseSheets } from './useCloseSheets';
import { WaterBar } from './WaterBar';

/** The amount is already the largest text here. Past this it would leave no room for minus and plus. */
const LARGEST = 1.35;

const UNITS = [
  { value: 'oz', label: 'oz' },
  { value: 'ml', label: 'ml' },
] as const;

const PRESETS: Record<WaterUnit, readonly { id: string; name: string; holds: number }[]> = {
  oz: [
    { id: 'glass', name: 'Glass', holds: 8 * ML_PER_OZ },
    { id: 'small-bottle', name: 'Small bottle', holds: 16 * ML_PER_OZ },
  ],
  ml: [
    { id: 'glass', name: 'Glass', holds: 250 },
    { id: 'small-bottle', name: 'Small bottle', holds: 500 },
  ],
};

/** The number, and a tap to type another one. */
function Amount({ amount, typing, onPress }: { amount: WaterAmount; typing: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={typing}
      testID="water-amount"
      accessibilityRole="button"
      accessibilityLabel={typing ? spokenAmount(amount) : `${spokenAmount(amount)}. Change the amount`}
      style={({ pressed }) => ({
        flexShrink: 1,
        minHeight: size.tap,
        paddingHorizontal: space.m,
        paddingBottom: space.gap,
        borderRadius: radius.card,
        backgroundColor: p.well,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {/* One height for every amount, so the keys below do not move while typing. */}
      <Column minHeight={type.hero.lineHeight} justifyContent="flex-end" borderBottomWidth={size.rule} borderBottomColor="ink">
        <Row alignItems="baseline" gap="xs">
          <Text
            // Four figures at the full size do not fit beside minus and plus on a small iPhone.
            variant={amount.text.length > 3 ? 'largeTitle' : 'hero'}
            tone={amount.text ? 'ink' : 'muted'}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={LARGEST}
            flexShrink={1}
          >
            {amount.text || '0'}
          </Text>
          <Text variant="value" tone="muted" maxFontSizeMultiplier={LARGEST}>
            {amount.unit}
          </Text>
        </Row>
      </Column>
    </Pressable>
  );
}

function RoundButton(props: { icon: IconComponent; label: string; disabled: boolean; onPress: () => void; testID: string }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled }}
      style={({ pressed }) => ({
        width: size.control,
        height: size.control,
        borderRadius: size.control / 2,
        borderWidth: 1,
        borderColor: p.ink,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: props.disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <Icon icon={props.icon} />
    </Pressable>
  );
}

function Presets({ amount, onPick }: { amount: WaterAmount; onPick: (a: WaterAmount) => void }) {
  const p = usePalette();
  return (
    <Row borderTopWidth={1} borderBottomWidth={1} borderColor="hairline">
      {PRESETS[amount.unit].map((preset) => {
        const choice = amountOf(preset.holds, amount.unit);
        const on = amount.text === choice.text;
        return (
          <Pressable
            key={preset.id}
            onPress={() => onPick(choice)}
            testID={`water-${preset.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${preset.name}, ${spokenAmount(choice)}`}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: size.tap,
              paddingVertical: space.gap,
              alignItems: 'center',
              borderTopWidth: size.rule,
              borderTopColor: on ? p.ink : 'transparent',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="strong">{choice.text}</Text>
            <Text variant="meta">{preset.name}</Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** How much, then Add. Typing happens in this sheet too, so nothing opens on top of it. */
export function WaterSheet() {
  const insets = useSafeAreaInsets();
  const water = useWater();
  const close = useCloseSheets();
  const added = useRef(false);
  /** Null until it is changed: the unit is only known once the log is read. */
  const [chosen, setChosen] = useState<WaterAmount | null>(null);
  /** What is being typed, and whether the next figure starts a new number. */
  const [draft, setDraft] = useState<{ amount: WaterAmount; fresh: boolean } | null>(null);

  const amount = chosen ?? startAmount(water.unit);
  const shown = draft?.amount ?? amount;
  const adding = canAdd(shown) ? (shown.ml ?? 0) : 0;
  const { message } = shown;

  useEffect(() => {
    if (message) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  const step = (dir: 1 | -1) => {
    feel.passed();
    setChosen(stepAmount(amount, dir));
  };
  const onKey = (key: KeypadKey) => {
    if (!draft) return;
    const from = draft.fresh && key !== 'delete' ? '' : draft.amount.text.replace(/,/g, '');
    setDraft({ amount: typeAmount(press(from, key), draft.amount.unit), fresh: false });
  };
  const back = () => {
    if (draft) setDraft(null);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const add = () => {
    // The sheet is still there for a moment after Add. A second tap is not a second drink.
    if (added.current || !water.ready || !canAdd(amount) || amount.ml === null) return;
    added.current = true;
    feel.lifted();
    water.add(amount.ml);
    close();
  };

  return (
    <Column
      padding="m"
      paddingTop="l"
      paddingBottom={insets.bottom + space.m}
      gap="m"
      backgroundColor="sheet"
      testID="water-sheet"
    >
      {/* The buttons are larger than their icons. This lines the icons up with everything below. */}
      <Row alignItems="center" justifyContent="space-between" marginHorizontal={(size.icon - size.tap) / 2}>
        <IconButton icon={BackIcon} label="Back" onPress={back} testID="water-back" />
        <Text variant="title" role="heading">
          Water
        </Text>
        <IconButton icon={CloseIcon} label="Close" onPress={close} testID="sheet-close" />
      </Row>

      <Row alignItems="center" justifyContent="space-between" gap="s">
        <Amount amount={shown} typing={draft !== null} onPress={() => setDraft({ amount, fresh: true })} />
        {draft ? null : (
          <Row gap="s">
            <RoundButton
              icon={MinusIcon}
              label="Less"
              disabled={stepAmount(amount, -1).ml === amount.ml}
              onPress={() => step(-1)}
              testID="water-minus"
            />
            <RoundButton
              icon={AddIcon}
              label="More"
              disabled={stepAmount(amount, 1).ml === amount.ml}
              onPress={() => step(1)}
              testID="water-plus"
            />
          </Row>
        )}
      </Row>

      <Column gap="s">
        {message ? (
          <Text variant="small" testID="water-message">
            {message}
          </Text>
        ) : (
          <Text variant="small" tone="muted" testID="water-progress">
            {water.ready ? `${ofTarget(water.totalMl + adding, water.targetMl, shown.unit)} today` : 'Reading your log'}
          </Text>
        )}
        <WaterBar loggedMl={water.totalMl} addingMl={adding} targetMl={water.targetMl} />
      </Column>

      {draft ? (
        <>
          <Segmented
            options={UNITS}
            value={shown.unit}
            onChange={(unit) => setDraft({ amount: switchUnit(shown, unit), fresh: true })}
            testID="water-unit"
          />
          <Keypad
            onKey={onKey}
            doneDisabled={!canAdd(shown)}
            onDone={() => {
              setChosen(typed(shown));
              setDraft(null);
            }}
          />
        </>
      ) : (
        <>
          <Presets
            amount={amount}
            onPick={(a) => {
              feel.lifted();
              setChosen(a);
            }}
          />
          <Button title={addTitle(amount)} onPress={add} disabled={!water.ready || !canAdd(amount)} testID="water-add" />
        </>
      )}
    </Column>
  );
}
