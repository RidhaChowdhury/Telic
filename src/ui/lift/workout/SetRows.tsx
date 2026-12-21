import { useEffect, useRef } from 'react';
import { Pressable, useWindowDimensions, type TextInputInstance } from 'react-native';

import { formatPlates, formatSet, inUnit, isBarbell, setLabel, stepperStep } from '@/domain/lifting';
import { toKg, type LiftExercise, type LiftSet, type WeightUnit } from '@/domain/log';
import type { LiftingSettings } from '@/domain/lifting';
import { Button, Column, DoneIcon, Icon, Row, Stepper, Text } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

const EFFORTS = [0, 1, 2, 3, 4] as const;
const effortWord = (rir: number) => (rir >= 4 ? '4+' : String(rir));

/** "W1" for warm-ups, "3" for work sets. */
export const rowNumber = (kind: 'work' | 'warmup', n: number) => (kind === 'warmup' ? `W${n}` : String(n));

function Number({ children, light }: { children: string; light?: boolean }) {
  return (
    <Column minWidth={size.icon + space.s}>
      <Text variant="strong" tone={light ? 'muted' : 'ink'}>
        {children}
      </Text>
    </Column>
  );
}

/** A set that is done: one line. Tapping it opens it again. The effort chip changes the effort. */
export function FinishedRow({
  testID,
  number,
  set,
  last,
  unit,
  showEffort,
  onReopen,
  onEffort,
}: {
  testID: string;
  number: string;
  set: LiftSet;
  last: string | null;
  unit: WeightUnit;
  /** False for warm-ups, and when effort is turned off. */
  showEffort: boolean;
  onReopen: () => void;
  onEffort: () => void;
}) {
  const warm = set.kind === 'warmup';
  const text = formatSet(set, unit);
  const effort = set.rir === null || set.rir === undefined ? null : `${effortWord(set.rir)} left`;
  return (
    <Row alignItems="center" gap="xs" testID={testID}>
      <Pressable
        onPress={onReopen}
        accessibilityRole="button"
        accessibilityLabel={`Set ${number}, ${text}, done${effort ? `, ${effort}` : ''}. Tap to open it again`}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: size.tap,
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: space.s,
          alignContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Number light={warm}>{number}</Number>
        <Text variant="strong" tone={warm ? 'muted' : 'ink'}>
          {text}
        </Text>
        {last ? (
          <Text variant="small" tone="muted">
            Last {last}
          </Text>
        ) : null}
      </Pressable>
      {showEffort ? (
        <Pressable
          onPress={onEffort}
          accessibilityRole="button"
          accessibilityLabel={effort ? `Effort, ${effort}. Change it` : 'Add effort'}
          style={({ pressed }) => ({ minHeight: size.tap, justifyContent: 'center', paddingHorizontal: space.s, opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="small" tone="muted">
            {effort ?? 'Effort'}
          </Text>
        </Pressable>
      ) : null}
      <Icon icon={DoneIcon} color="muted" small />
    </Row>
  );
}

/** A set still to do, below the current one. */
export function UpcomingRow({
  testID,
  number,
  set,
  last,
  unit,
}: {
  testID: string;
  number: string;
  set: LiftSet;
  last: string | null;
  unit: WeightUnit;
}) {
  const warm = set.kind === 'warmup';
  const text = formatSet(set, unit);
  return (
    <Row alignItems="center" gap="s" flexWrap="wrap" minHeight={size.tap} testID={testID} accessible aria-label={`Set ${number}, ${text || 'no target yet'}${last ? `. Last time ${last}` : ''}`}>
      <Number light={warm}>{number}</Number>
      <Text tone={warm ? 'muted' : 'ink'}>{text || '–'}</Text>
      {last ? (
        <Text variant="small" tone="muted">
          Last {last}
        </Text>
      ) : null}
    </Row>
  );
}

/** "How many more could you have done?" with 0, 1, 2, 3, 4+. */
export function EffortPicker({ value, onPick }: { value: number | null; onPick: (rir: number) => void }) {
  const p = usePalette();
  return (
    <Column gap="xs" paddingBottom="s">
      <Text variant="small" tone="muted">
        How many more could you have done?
      </Text>
      <Row gap="xs">
        {EFFORTS.map((n) => {
          const on = value === n;
          return (
            <Pressable
              key={n}
              onPress={() => onPick(n)}
              testID={`effort-${n}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={n === 4 ? '4 or more reps left' : `${n} ${n === 1 ? 'rep' : 'reps'} left`}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: size.tap,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.l,
                backgroundColor: on ? p.ink : p.track,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text variant="strong" style={{ color: on ? p.page : p.ink }}>
                {effortWord(n)}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Column>
  );
}

/** The set to do now: large steppers and a full-width Done. */
export function CurrentCard({
  exercise,
  setIndex,
  last,
  unit,
  settings,
  needReps,
  onWeight,
  onReps,
  onDone,
}: {
  exercise: LiftExercise;
  setIndex: number;
  last: string | null;
  unit: WeightUnit;
  settings: LiftingSettings;
  needReps: boolean;
  onWeight: (kg: number | null) => void;
  onReps: (reps: number | null) => void;
  onDone: () => void;
}) {
  // At big text sizes the large number would not fit between the buttons.
  const roomy = useWindowDimensions().fontScale < 1.3;
  const reps = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (needReps) reps.current?.focus();
  }, [needReps]);
  const set = exercise.sets[setIndex]!;
  const plates = formatPlates(exercise, set.weightKg, settings, unit);
  const shown = set.weightKg === null ? null : inUnit(set.weightKg, unit);
  return (
    <Column
      gap="s"
      padding="m"
      borderRadius="card"
      borderWidth={2}
      borderColor="ink"
      backgroundColor="page"
    >
      <Row justifyContent="space-between" alignItems="baseline" gap="s" flexWrap="wrap">
        <Text variant="strong">{setLabel(exercise, setIndex)}</Text>
        {last ? (
          <Text variant="small" tone="muted">
            Last {last}
          </Text>
        ) : null}
      </Row>
      <Text variant="small" tone="muted">
        Weight, {unit}
      </Text>
      <Stepper
        large={roomy}
        label="Weight"
        value={shown}
        step={stepperStep(unit)}
        onChange={(v) => onWeight(v === null ? null : toKg(v, unit))}
        testID="set-weight"
      />
      <Text variant="small" tone="muted">
        Reps
      </Text>
      <Stepper large={roomy} label="Reps" value={set.reps} step={1} onChange={onReps} inputRef={reps} testID="set-reps" />
      {/* Barbell lifts always show this line, so Done does not move when a weight is typed. */}
      {isBarbell(exercise.plan ?? { equipment: '' }) ? (
        <Text variant="small" tone="muted">
          {plates ?? (set.weightKg === null ? 'Set a weight to see the plates' : 'Lighter than the bar')}
        </Text>
      ) : null}
      {needReps ? (
        <Text variant="small" role="alert">
          Add the reps first, then tap Done.
        </Text>
      ) : null}
      <Button title="Done" onPress={onDone} testID="set-done" />
    </Column>
  );
}
