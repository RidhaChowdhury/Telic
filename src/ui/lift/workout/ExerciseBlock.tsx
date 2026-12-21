import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { reopenSet, type SetRef } from '@/domain/lifting';
import { changeReps, changeWeight, setEffort } from '@/domain/lifting/edit';
import type { LiftSet, WorkoutSession } from '@/domain/log';
import type { Band } from '@/domain/types';
import type { Lifting } from '@/state/useLifting';
import { Column, Icon, IconButton, MoreIcon, Row, SupersetIcon, Text } from '@/ui/kit';
import { size, space } from '@/ui/theme';

import { ExerciseMenu } from './ExerciseMenu';
import { lastTime, numbering, repRangeText, todayLine } from './lines';
import { CurrentCard, EffortPicker, FinishedRow, rowNumber, UpcomingRow } from './SetRows';

const historyHref = (id: string | undefined, name: string) =>
  id ? (`/lift/exercise/${id}` as const) : (`/lift/exercise/by-name?name=${encodeURIComponent(name)}` as const);

/** One exercise: heading, today's target, a row for every set, and the menu. */
export function ExerciseBlock({
  index,
  band,
  count,
  session,
  past,
  current,
  lifting,
  needReps,
  nextLinked,
  joinedAbove,
  onDone,
  onMenu,
  onLayoutY,
  onCardY,
}: {
  index: number;
  /** Today's band, for the open set's fill. */
  band: Band | null;
  count: number;
  session: WorkoutSession;
  /** The work sets of this lift last time, for "Last 225 × 7" on every row. */
  past: readonly LiftSet[];
  current: SetRef | null;
  lifting: Lifting;
  needReps: boolean;
  nextLinked: boolean;
  /** Linked with the exercise above: sits close under it. */
  joinedAbove: boolean;
  onDone: () => void;
  /** Told when this exercise's menu opens and closes: the screen stays put while it is open. */
  onMenu: (open: boolean) => void;
  onLayoutY: (y: number) => void;
  onCardY: (y: number) => void;
}) {
  const exercise = session.exercises[index]!;
  const { unit, settings, update } = lifting;
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    onMenu(true);
    return () => onMenu(false);
  }, [menu, onMenu]);
  const [effortRow, setEffortRow] = useState<number | null>(null);
  const nums = numbering(exercise);
  const plan = exercise.plan;
  const today = todayLine(exercise.sets, unit);
  const linked = (plan?.superset ?? null) !== null;
  const mine = current?.exercise === index ? current.set : null;
  const at = (set: number): SetRef => ({ exercise: index, set });

  // No gap: the rows are a ledger ruled by their own hairlines.
  return (
    <Column
      onLayout={(e) => onLayoutY(e.nativeEvent.layout.y)}
      marginTop={joinedAbove ? -(space.l - space.s) : 0}
      borderLeftWidth={linked ? space.xs : 0}
      borderLeftColor="ink"
      paddingLeft={linked ? 's' : 0}
    >
      {linked ? (
        <Row alignItems="center" gap="xs">
          <Icon icon={SupersetIcon} color="muted" small />
          <Text variant="small" tone="muted">
            Superset
          </Text>
        </Row>
      ) : null}
      <Row alignItems="flex-start" gap="xs">
        <Pressable
          onPress={() => router.push(historyHref(exercise.exerciseId, exercise.name))}
          testID={`exercise-name-${index}`}
          accessibilityRole="button"
          accessibilityLabel={`${exercise.name}. Open its history`}
          style={({ pressed }) => ({ flex: 1, minHeight: size.tap, justifyContent: 'center', alignItems: 'flex-start', opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="title" textAlign="left">{exercise.name}</Text>
          {plan ? (
            <Text variant="small" tone="muted">
              {repRangeText(plan.repMin, plan.repMax)}
            </Text>
          ) : null}
        </Pressable>
        <IconButton icon={MoreIcon} label={`${exercise.name} menu`} onPress={() => setMenu((m) => !m)} testID={`exercise-menu-${index}`} />
      </Row>
      {menu ? <ExerciseMenu index={index} exercise={exercise} count={count} nextLinked={nextLinked} lifting={lifting} close={() => setMenu(false)} /> : null}
      <Text variant="meta" paddingBottom="s">
        {today ? `Today: ${today}` : 'Today: type your first weight and reps'}
      </Text>
      {exercise.sets.map((set, j) => {
        const { kind, n } = nums[j]!;
        const number = rowNumber(kind, n);
        const last = kind === 'work' ? lastTime(past, n - 1, unit) : null;
        const id = `set-row-${index}-${j}`;
        if (mine === j) {
          return (
            <Column key={j} testID={id} paddingBottom="s" onLayout={(e) => onCardY(e.nativeEvent.layout.y)}>
              <CurrentCard
                band={band}
                exercise={exercise}
                setIndex={j}
                last={last}
                unit={unit}
                settings={settings}
                needReps={needReps}
                onWeight={(kg) => update((s) => changeWeight(s, at(j), kg, settings, unit))}
                onReps={(reps) => update((s) => changeReps(s, at(j), reps, settings, unit))}
                onDone={onDone}
              />
            </Column>
          );
        }
        if (!set.done) return <UpcomingRow key={j} testID={id} number={number} set={set} last={last} unit={unit} />;
        const justDone = session.lastSet?.exercise === index && session.lastSet.set === j;
        const asking = kind === 'work' && settings.askEffort && ((justDone && (set.rir ?? null) === null) || effortRow === j);
        return (
          <Column key={j}>
            <FinishedRow
              testID={id}
              number={number}
              set={set}
              last={last}
              unit={unit}
              showEffort={kind === 'work' && settings.askEffort}
              onReopen={() => update((s) => reopenSet(s, at(j)))}
              onEffort={() => setEffortRow((r) => (r === j ? null : j))}
            />
            {asking ? (
              <EffortPicker
                value={set.rir ?? null}
                onPick={(rir) => {
                  update((s) => setEffort(s, at(j), rir));
                  setEffortRow(null);
                }}
              />
            ) : null}
          </Column>
        );
      })}
    </Column>
  );
}
