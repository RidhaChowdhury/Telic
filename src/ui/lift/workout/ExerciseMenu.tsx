import { router } from 'expo-router';
import { useState } from 'react';

import { addSet, changeWarmups, linkWithNext, moveExercise, removeExercise, removeLastSet, unlink } from '@/domain/lifting/edit';
import { MAX_WARMUPS, workSets } from '@/domain/lifting';
import type { LiftExercise } from '@/domain/log';
import type { Lifting } from '@/state/useLifting';
import { size } from '@/ui/theme';
import {
  AddIcon,
  Button,
  Card,
  ChevronDown,
  ChevronUp,
  Column,
  DeleteIcon,
  ListRow,
  MinusIcon,
  Row,
  Stepper,
  SupersetIcon,
  SwapIcon,
  Text,
  UnlinkIcon,
} from '@/ui/kit';

/** The inline menu under an exercise's heading. `close` hides it. */
export function ExerciseMenu({
  index,
  exercise,
  count,
  nextLinked,
  lifting,
  close,
}: {
  index: number;
  exercise: LiftExercise;
  /** How many exercises the workout has. */
  count: number;
  /** The next exercise is already in this one's superset. */
  nextLinked: boolean;
  lifting: Lifting;
  close: () => void;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { update, settings, unit } = lifting;
  const warmups = exercise.sets.filter((s) => s.kind === 'warmup').length;
  const linked = exercise.plan?.superset != null;
  const act = (change: Parameters<Lifting['update']>[0], closeAfter = false) => {
    update(change);
    if (closeAfter) close();
  };
  const row = (id: string, props: Parameters<typeof ListRow>[0]) => (
    <Column key={id} testID={id}>
      <ListRow {...props} />
    </Column>
  );
  return (
    <Card backgroundColor="page" gap="xs">
      {row('menu-add-set', { icon: AddIcon, label: 'Add set', onPress: () => act((s) => addSet(s, index)) })}
      {workSets(exercise.sets).length > 1
        ? row('menu-remove-set', { icon: MinusIcon, label: 'Remove last set', onPress: () => act((s) => removeLastSet(s, index)) })
        : null}
      <Row alignItems="center" gap="m" minHeight={size.tap} justifyContent="space-between" flexWrap="wrap">
        <Text>Warm-ups</Text>
        <Column width={size.tap * 4}>
          <Stepper
            label="Warm-ups"
            value={warmups}
            min={0}
            max={MAX_WARMUPS}
            onChange={(v) => v !== null && act((s) => changeWarmups(s, index, v, settings, unit))}
            testID="menu-warmups"
          />
        </Column>
      </Row>
      {row('menu-swap', {
        icon: SwapIcon,
        label: 'Swap exercise',
        onPress: () => {
          close();
          router.push(`/lift/picker?for=workout&replace=${index}`);
        },
      })}
      {index > 0 ? row('menu-move-up', { icon: ChevronUp, label: 'Move up', onPress: () => act((s) => moveExercise(s, index, -1), true) }) : null}
      {index < count - 1 ? row('menu-move-down', { icon: ChevronDown, label: 'Move down', onPress: () => act((s) => moveExercise(s, index, 1), true) }) : null}
      {linked
        ? row('menu-unlink', { icon: UnlinkIcon, label: 'Unlink superset', onPress: () => act((s) => unlink(s, index), true) })
        : index < count - 1 && !nextLinked
          ? row('menu-superset', { icon: SupersetIcon, label: 'Superset with next', onPress: () => act((s) => linkWithNext(s, index), true) })
          : null}
      {confirmRemove ? (
        <Column gap="s" paddingTop="s">
          <Text variant="small" tone="muted">
            Remove {exercise.name} and its sets from this workout?
          </Text>
          <Row gap="s">
            <Column flex={1}>
              <Button title="Remove" onPress={() => act((s) => removeExercise(s, index), true)} testID="menu-remove-confirm" />
            </Column>
            <Column flex={1}>
              <Button title="Keep it" kind="secondary" onPress={() => setConfirmRemove(false)} />
            </Column>
          </Row>
        </Column>
      ) : (
        row('menu-remove', { icon: DeleteIcon, label: 'Remove exercise', last: true, onPress: () => setConfirmRemove(true) })
      )}
    </Card>
  );
}
