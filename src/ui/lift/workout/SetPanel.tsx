import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, type TextInputInstance } from 'react-native';

import {
  formatGoal,
  formatPlates,
  formatRest,
  formatSet,
  inUnit,
  isBarbell,
  setLabel,
  stepperStep,
  type LiftingSettings,
  type PanelState,
  type SetRef,
} from '@/domain/lifting';
import { toKg, type LiftSet, type WeightUnit, type WorkoutSession } from '@/domain/log';
import type { Band } from '@/domain/types';
import { BandBlock, BandPill, Button, Card, Column, Icon, RestIcon, Row, Stepper, Text } from '@/ui/kit';
import { BAND_LABEL, size, space, type } from '@/ui/theme';

import { EffortPicker } from './EffortPicker';
import { loggedLine, setName } from './lines';
import { LoggedLine } from './LoggedLine';
import { REST_STEP, RestButton, RestProgress } from './RestControls';
import type { RestClock } from './useRest';

export interface SetPanelActions {
  readonly weight: (at: SetRef, kg: number | null) => void;
  readonly reps: (at: SetRef, reps: number | null) => void;
  /** Logs the set. The screen first saves a number still being typed, and asks for missing reps. */
  readonly done: () => void;
  /** Takes the last Done on this set back. */
  readonly undoDone: (at: SetRef) => void;
  readonly effort: (at: SetRef, rir: number) => void;
  /** Seconds more or less rest. */
  readonly shiftRest: (sec: number) => void;
  readonly openRest: () => void;
  /** Ends the rest and starts this lift. Without a lift the rest just ends. */
  readonly start: (exercise: number | null) => void;
  readonly bringBack: () => void;
  readonly add: () => void;
  readonly finish: () => void;
}

/**
 * TEMPORARY: the bottom panel of a lift's page, with the controls the app had.
 * The whole panel (doing a set, logging it, effort, rest, what is next) is being
 * redesigned; a new one takes these same inputs and actions. It decides
 * nothing: `state` says what it is for. No other part of the screen knows its
 * height or where Done is. It names the band whenever there is one, because the
 * bar below colours the set to do with it.
 */
export function SetPanel({
  state,
  session,
  shown,
  band,
  unit,
  settings,
  last,
  clock,
  needReps,
  actions,
}: {
  state: PanelState;
  session: WorkoutSession;
  /** The lift on screen. */
  shown: number;
  /** Today's call. */
  band: Band | null;
  unit: WeightUnit;
  settings: LiftingSettings;
  /** The same set last time: "225 × 7". */
  last: string | null;
  /** The running rest. Null when there is none. */
  clock: RestClock | null;
  /** Done was tapped without reps: ask for them. */
  needReps: boolean;
  actions: SetPanelActions;
}) {
  const name = (i: number) => session.exercises[i]!.name;
  const goal = (at: SetRef) => formatGoal(session.exercises[at.exercise]!.sets[at.set]!, unit);
  const pill = band ? <BandPill band={band} label={BAND_LABEL[band]} /> : null;

  switch (state.kind) {
    case 'empty':
      return (
        <Frame band={null} foot={<Button title="Add a lift" onPress={actions.add} testID="workout-add-exercise" />}>
          <Text variant="title">No lifts in this workout</Text>
          <Text>Add one and its sets show up here.</Text>
        </Frame>
      );
    case 'set':
      return (
        <DoSet
          key={`${state.at.exercise}-${state.at.set}-${session.exercises[state.at.exercise]!.sets[state.at.set]!.dropping ? 'drop' : ''}`}
          at={state.at}
          session={session}
          band={band}
          pill={pill}
          unit={unit}
          settings={settings}
          last={last}
          needReps={needReps}
          actions={actions}
        />
      );
    case 'rest': {
      const { next, after } = state;
      const here = next?.exercise === shown;
      const logged = loggedLine(session, after, unit, after.exercise !== shown || state.logged.length > 1);
      const title = !next
        ? 'End the rest'
        : here
          ? `Start ${setName(session.exercises[next.exercise]!, next.set).toLowerCase()}`
          : `Go to ${name(next.exercise)}`;
      return (
        <Frame
          band={null}
          foot={
            <Button
              title={title}
              note={here && next ? goal(next) || undefined : undefined}
              onPress={() => actions.start(next?.exercise ?? null)}
              testID="rest-skip"
            />
          }
        >
          <LoggedLine
            text={logged.text}
            action="Undo"
            label={logged.undo}
            onPress={() => actions.undoDone(after)}
            testID="set-undo"
          />
          <Row alignItems="center" gap="s" flexWrap="wrap">
            <Pressable
              onPress={actions.openRest}
              testID="rest-bar"
              accessibilityRole="button"
              accessibilityLabel={`Rest, ${formatRest(clock?.left ?? 0)} left. Open the rest timer`}
              style={({ pressed }) => ({
                flex: 1,
                minWidth: size.tap * 2,
                minHeight: size.tap,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon icon={RestIcon} color="muted" />
              <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit flexShrink={1}>
                {formatRest(clock?.left ?? 0)}
              </Text>
            </Pressable>
            <RestButton
              title="−15"
              label="Take 15 seconds off the rest"
              testID="rest-minus"
              onPress={() => actions.shiftRest(-REST_STEP)}
            />
            <RestButton
              title="+15"
              label="Add 15 seconds to the rest"
              testID="rest-plus"
              onPress={() => actions.shiftRest(REST_STEP)}
            />
            {pill}
          </Row>
          {clock ? <RestProgress clock={clock} /> : null}
          <Efforts logged={state.logged} session={session} ask={settings.askEffort} onPick={actions.effort} />
        </Frame>
      );
    }
    case 'skipped':
      return (
        <Frame
          band={null}
          foot={
            <>
              {state.next ? (
                <Button
                  title={`Go to ${name(state.next.exercise)}`}
                  onPress={() => actions.start(state.next!.exercise)}
                  testID="lift-next"
                />
              ) : (
                <Button title="Finish workout" onPress={actions.finish} testID="workout-finish-bottom" />
              )}
              <Button title="Do it after all" kind="quiet" onPress={actions.bringBack} testID="lift-bring-back" />
            </>
          }
        >
          <Head title="Skipped" pill={pill} />
          <Text variant="meta">It stays in your plan for next time.</Text>
        </Frame>
      );
    case 'done':
      return (
        <Frame
          band={null}
          foot={
            state.next ? (
              <Button
                title={`Go to ${name(state.next.exercise)}`}
                onPress={() => actions.start(state.next!.exercise)}
                testID="lift-next"
              />
            ) : (
              <Button title="Finish workout" onPress={actions.finish} testID="workout-finish-bottom" />
            )
          }
        >
          <Head title={state.next ? `${name(shown)} is done` : 'Every set is done'} pill={pill} />
          <Text variant="meta">Tap a set above to fix it.</Text>
          <Efforts logged={state.logged} session={session} ask={settings.askEffort} onPick={actions.effort} />
        </Frame>
      );
  }
}

function Head({ title, pill }: { title: string; pill: ReactNode }) {
  return (
    <Row justifyContent="space-between" alignItems="center" gap="s" flexWrap="wrap" minHeight={size.pill}>
      <Text variant="strong" flexShrink={1}>
        {title}
      </Text>
      {pill}
    </Row>
  );
}

/** The block itself. When large text needs more room than there is, the inside scrolls and the button stays. */
function Frame({ band, children, foot }: { band: Band | null; children: ReactNode; foot: ReactNode }) {
  const inside = (
    <>
      <ScrollView
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ gap: space.s }}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        {children}
      </ScrollView>
      {foot}
    </>
  );
  return (
    <Column testID="set-panel" flexShrink={1} marginHorizontal="s" marginTop="s">
      {band ? (
        <BandBlock band={band} flexShrink={1}>
          {inside}
        </BandBlock>
      ) : (
        <Card flexShrink={1}>{inside}</Card>
      )}
    </Column>
  );
}

/** One question per lift that was just done: two or three after a superset round. */
function Efforts({
  logged,
  session,
  ask,
  onPick,
}: {
  logged: readonly SetRef[];
  session: WorkoutSession;
  ask: boolean;
  onPick: (at: SetRef, rir: number) => void;
}) {
  if (!ask) return null;
  return logged.map((at) => (
    <EffortPicker
      key={`${at.exercise}-${at.set}`}
      title={logged.length > 1 ? `${session.exercises[at.exercise]!.name}: how many more?` : undefined}
      prefix={logged.length > 1 ? `effort-${at.exercise}` : 'effort'}
      value={session.exercises[at.exercise]!.sets[at.set]!.rir ?? null}
      onPick={(rir) => onPick(at, rir)}
    />
  ));
}

/** Weight, reps and Done, for a set or for the second part of a drop set. */
function DoSet({
  at,
  session,
  band,
  pill,
  unit,
  settings,
  last,
  needReps,
  actions,
}: {
  at: SetRef;
  session: WorkoutSession;
  band: Band | null;
  pill: ReactNode;
  unit: WeightUnit;
  settings: LiftingSettings;
  last: string | null;
  needReps: boolean;
  actions: SetPanelActions;
}) {
  const exercise = session.exercises[at.exercise]!;
  const set: LiftSet = exercise.sets[at.set]!;
  const now = set.dropping && set.drop ? set.drop : set;
  // At big text sizes the large number would not fit between the buttons.
  const roomy = useWindowDimensions().fontScale < 1.3;
  const reps = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (needReps) reps.current?.focus();
  }, [needReps]);
  const barbell = isBarbell(exercise.plan ?? { equipment: '' });
  const plates = formatPlates(exercise, now.weightKg, settings, unit);
  const note = set.dropping
    ? 'Drop: go on without rest'
    : set.style === 'failure'
      ? 'To failure'
      : set.style === 'drop'
        ? 'Drop set'
        : null;
  const firstPart = formatSet(set, unit);
  const spoken = `${setName(exercise, at.set).toLowerCase()} of ${exercise.name}`;
  return (
    <Frame band={band} foot={<Button title="Done" onPress={actions.done} testID="set-done" />}>
      {/* Above the rest, so Done stays where it was. */}
      {set.dropping ? (
        <LoggedLine
          text={`${firstPart} logged`}
          action="Undo"
          label={`Undo the first part of ${spoken}, ${firstPart}. It goes back to not done`}
          onPress={() => actions.undoDone(at)}
          testID="set-undo"
        />
      ) : set.reopened ? (
        <LoggedLine
          text="This set was logged"
          action="Not done"
          label={`Not done. Takes ${spoken} out of the log`}
          onPress={() => actions.undoDone(at)}
          testID="set-not-done"
        />
      ) : null}
      <Head title={[setLabel(exercise, at.set), note].filter(Boolean).join(' · ')} pill={pill} />
      <Text variant="label">Weight, {unit}</Text>
      <Stepper
        large={roomy}
        label="Weight"
        value={now.weightKg === null ? null : inUnit(now.weightKg, unit)}
        step={stepperStep(unit)}
        onChange={(v) => actions.weight(at, v === null ? null : toKg(v, unit))}
        testID="set-weight"
      />
      <Text variant="label">Reps</Text>
      <Stepper
        large={roomy}
        label="Reps"
        value={now.reps}
        step={1}
        onChange={(v) => actions.reps(at, v)}
        inputRef={reps}
        testID="set-reps"
      />
      {/* One line is always held for the plates and last time, so Done does not move while the weight changes. */}
      <Row minHeight={type.h2.lineHeight} justifyContent="space-between" columnGap="m" flexWrap="wrap">
        <Text variant="label">
          {barbell ? (plates ?? (now.weightKg === null ? 'Set a weight to see the plates' : 'Lighter than the bar')) : ''}
        </Text>
        {last && !set.dropping ? <Text variant="label">Last {last}</Text> : null}
      </Row>
      {needReps ? (
        <Text variant="small" role="alert">
          Add the reps first, then tap Done.
        </Text>
      ) : null}
    </Frame>
  );
}
