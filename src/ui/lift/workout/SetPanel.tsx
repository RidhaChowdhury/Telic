import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView } from 'react-native';

import {
  formatGoal,
  formatPlates,
  formatRest,
  formatSet,
  inUnit,
  isBarbell,
  keysFor,
  loads,
  nearestInstead,
  setLabel,
  type LiftingSettings,
  type PanelState,
  type SetRef,
} from '@/domain/lifting';
import { toKg, type LiftExercise, type LiftSet, type WeightUnit, type WorkoutSession } from '@/domain/log';
import type { Band } from '@/domain/types';
import { BandBlock, BandPill, Button, Card, Column, Icon, RestIcon, Row, Text } from '@/ui/kit';
import { BAND_LABEL, size, space, type } from '@/ui/theme';

import { EffortPicker } from './EffortPicker';
import { loggedLine, setName } from './lines';
import { LoggedLine } from './LoggedLine';
import { NumberField, type NumberFieldRef } from './NumberField';
import { REST_STEP, RestButton, RestProgress } from './RestControls';
import { StepButton } from './StepButton';
import type { RestClock } from './useRest';
import { WeightDial } from './WeightDial';

/** The line itself is short, so its target reaches into the space around it. */
const NEAREST_SLOP = { top: 13, bottom: 13, left: space.s, right: space.s };

export interface SetPanelActions {
  readonly weight: (at: SetRef, kg: number) => void;
  readonly reps: (at: SetRef, reps: number) => void;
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
 * The bottom panel of a lift's page: doing a set, logging it, effort, rest, what is next. It decides nothing: `state`
 * says what it is for. No other part of the screen knows its height or where Done is. It names the band whenever there
 * is one, because the bar below colours the set to do with it.
 */
export function SetPanel({
  state,
  session,
  shown,
  band,
  unit,
  settings,
  last,
  history,
  typing,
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
  /** The lift on screen in earlier workouts, newest first. */
  history: readonly LiftExercise[];
  /** The keyboard is up, so there is less room. */
  typing: boolean;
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
          history={history}
          typing={typing}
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
          <Efforts logged={state.logged} session={session} settings={settings} onPick={actions.effort} />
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
          <Efforts logged={state.logged} session={session} settings={settings} onPick={actions.effort} />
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
    <Column testID="set-panel" flexShrink={1} marginHorizontal="m" marginTop="s">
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
  settings,
  onPick,
}: {
  logged: readonly SetRef[];
  session: WorkoutSession;
  settings: LiftingSettings;
  onPick: (at: SetRef, rir: number) => void;
}) {
  if (!settings.askEffort) return null;
  return logged.map((at) => (
    <EffortPicker
      key={`${at.exercise}-${at.set}`}
      lift={logged.length > 1 ? session.exercises[at.exercise]!.name : undefined}
      scale={settings.effortScale ?? 'rpe'}
      prefix={logged.length > 1 ? `effort-${at.exercise}` : 'effort'}
      value={session.exercises[at.exercise]!.sets[at.set]!.rir ?? null}
      onPick={(rir) => onPick(at, rir)}
    />
  ));
}

/** The most the app takes for one set. */
const MAX_WEIGHT: Readonly<Record<WeightUnit, number>> = { lb: 1500, kg: 680 };
const MAX_REPS = 1000;

/** Weight, reps and Done, for a set or for the second part of a drop set. */
function DoSet({
  at,
  session,
  band,
  pill,
  unit,
  settings,
  last,
  history,
  typing,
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
  history: readonly LiftExercise[];
  typing: boolean;
  needReps: boolean;
  actions: SetPanelActions;
}) {
  const exercise = session.exercises[at.exercise]!;
  const set: LiftSet = exercise.sets[at.set]!;
  const now = set.dropping && set.drop ? set.drop : set;
  const weight = useRef<NumberFieldRef>(null);
  const reps = useRef<NumberFieldRef>(null);
  useEffect(() => {
    if (needReps) reps.current?.focus();
  }, [needReps]);

  const saved = now.weightKg === null ? null : inUnit(now.weightKg, unit);
  /** What goes by while the dial turns. */
  const [passing, setPassing] = useState<number | null>(null);
  const load = passing ?? saved;
  const can = loads(exercise.plan?.equipment ?? '', settings, unit);
  const keysAt = (w: number) => keysFor(exercise, at.set, w, history, { lighter: !!session.program?.lighter, settings, unit });
  // Without a weight there is only one way to go: to the lightest that can be loaded.
  const keys = load === null ? { ...keysAt(0), down: null, forward: null, up: { by: can[0]!, to: can[0]! } } : keysAt(load);
  const setWeight = (w: number) => {
    weight.current?.show(w);
    if (w !== saved) actions.weight(at, toKg(w, unit));
  };
  // A key goes on from the number in the field, also from one that is still being typed.
  const step = (way: 'down' | 'up') => {
    const from = weight.current?.read() ?? saved;
    const to = (from === null ? keys : keysAt(from))[way]?.to;
    if (to !== undefined) setWeight(to);
  };
  const stepReps = (by: number) => {
    const to = Math.min(MAX_REPS, Math.max(0, (reps.current?.read() ?? now.reps ?? 0) + by));
    reps.current?.show(to);
    if (to !== now.reps) actions.reps(at, to);
  };

  const instead = load === null ? null : nearestInstead(load, exercise, history, settings, unit);
  const barbell = isBarbell(exercise.plan ?? { equipment: '' });
  const plates = barbell ? formatPlates(exercise, load === null ? null : toKg(load, unit), settings, unit) : null;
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
    <Frame band={band} foot={<Button title="Done" big onPress={actions.done} testID="set-done" />}>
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
      <Row justifyContent="space-between" columnGap="m" flexWrap="wrap">
        <Text variant="label">Weight, {unit}</Text>
        {keys.words ? (
          <Text variant="label" testID="set-suggestion">
            {keys.words}
          </Text>
        ) : null}
      </Row>
      <Row alignItems="center" gap="s">
        <StepButton
          way="down"
          what="weight"
          step={keys.down}
          ring={keys.forward === 'down'}
          onPress={() => step('down')}
          testID="set-weight-minus"
        />
        <NumberField
          ref={weight}
          label="Weight"
          value={saved}
          passing={passing}
          max={MAX_WEIGHT[unit]}
          onChange={(w) => actions.weight(at, toKg(w, unit))}
          testID="set-weight"
        />
        <StepButton
          way="up"
          what="weight"
          step={keys.up}
          ring={keys.forward === 'up'}
          onPress={() => step('up')}
          testID="set-weight-plus"
        />
      </Row>
      {typing ? null : (
        <WeightDial loads={can} value={saved} unit={unit} onPass={setPassing} onChange={setWeight} onStep={step} />
      )}
      {/* One line is always held for the plates and last time, so nothing jumps while the weight changes. */}
      <Row minHeight={type.h2.lineHeight} justifyContent="space-between" columnGap="m" flexWrap="wrap">
        {instead !== null ? (
          <Pressable
            onPress={() => setWeight(instead)}
            hitSlop={NEAREST_SLOP}
            testID="weight-nearest"
            accessibilityRole="button"
            accessibilityLabel={`Nearest you can load: ${instead}. Use it`}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text variant="label" textDecorationLine="underline">
              Nearest you can load: {instead}
            </Text>
          </Pressable>
        ) : (
          <Text variant="label" flexShrink={1}>
            {plates ?? (barbell && load === null ? 'Set a weight to see the plates' : '')}
          </Text>
        )}
        {last && !set.dropping ? <Text variant="label">Last {last}</Text> : null}
      </Row>
      <Row alignItems="center" gap="s">
        <StepButton
          way="down"
          what="reps"
          step={now.reps === null || now.reps > 0 ? { by: 1 } : null}
          onPress={() => stepReps(-1)}
          testID="set-reps-minus"
        />
        <Column flex={1} alignItems="center">
          <NumberField
            ref={reps}
            label="Reps"
            value={now.reps}
            max={MAX_REPS}
            whole
            small
            onChange={(n) => actions.reps(at, n)}
            testID="set-reps"
          />
          <Text variant="label">reps</Text>
        </Column>
        <StepButton way="up" what="reps" step={{ by: 1 }} onPress={() => stepReps(1)} testID="set-reps-plus" />
      </Row>
      {needReps ? (
        <Text variant="small" role="alert">
          Add the reps first, then tap Done.
        </Text>
      ) : null}
    </Frame>
  );
}
