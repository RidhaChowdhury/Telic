import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { LIFT_TYPE_LABEL, REP_RANGE, type LiftType } from '@/domain/lifting';
import { muscleLabel } from '@/state/exercises';
import { newId } from '@/state/logStore';
import { useLog, useLogActions } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { Button, Card, Column, DoneIcon, Field, Hairline, Icon, Label, ListRow, Stepper, Text } from '@/ui/kit';
import { ChoiceChips } from '@/ui/lift/picker/ChoiceChips';
import { buildExercise, CREATE_MUSCLES, EQUIPMENT, isLowerBody, nameError } from '@/ui/lift/picker/createExercise';

const TYPES: readonly LiftType[] = ['compound', 'two-muscle', 'isolation'];

/** A lift of your own: name, type, rep range, equipment and main muscle. Goes back to the picker with it selected. */
export default function CreateExercise() {
  const params = useLocalSearchParams<{ name?: string; for?: string; id?: string; replace?: string }>();
  const customExercises = useLog((s) => s.log.customExercises);
  const { putExercise } = useLogActions();
  const [name, setName] = useState(params.name ?? '');
  const [liftType, setLiftType] = useState<LiftType>('two-muscle');
  const [range, setRange] = useState<readonly [number, number]>(REP_RANGE['two-muscle']);
  const [equipment, setEquipment] = useState<string>('barbell');
  const [muscleId, setMuscleId] = useState<string>(CREATE_MUSCLES[0].id);
  const [tried, setTried] = useState(false);

  const error = nameError(name, customExercises);
  // An empty name is only an error once they try to save; a taken name shows as they type.
  const shown = error && (tried || name.trim()) ? error : null;

  const pickType = (t: LiftType) => {
    setLiftType(t);
    setRange(REP_RANGE[t]);
  };

  const save = () => {
    setTried(true);
    if (error) return;
    const id = `custom-${newId()}`;
    putExercise(buildExercise({ name, liftType, repMin: range[0], repMax: range[1], equipment, muscleId }, id));
    const back = { for: params.for, id: params.id, replace: params.replace, created: id };
    router.dismissTo({
      pathname: '/lift/picker',
      params: Object.fromEntries(Object.entries(back).filter(([, v]) => v !== undefined)),
    });
  };

  return (
    <Screen>
      <Column gap="s">
        <Label>Name</Label>
        <Field
          label="Name"
          placeholder="Incline cable fly"
          value={name}
          onChangeText={setName}
          onSubmit={save}
          testID="create-name"
        />
        {shown ? (
          <Text variant="small" testID="create-error" role="alert">
            {shown}
          </Text>
        ) : null}
      </Column>

      <Column gap="s">
        <Label>Lift type</Label>
        <Column>
          <Hairline />
          {TYPES.map((t, i) => (
            <Column key={t} testID={`create-type-${t}`}>
              <ListRow
                label={LIFT_TYPE_LABEL[t]}
                detail={`${REP_RANGE[t][0]} to ${REP_RANGE[t][1]} reps`}
                onPress={() => pickType(t)}
                trailing={t === liftType ? <Icon icon={DoneIcon} label="Selected" /> : undefined}
                last={i === TYPES.length - 1}
              />
            </Column>
          ))}
        </Column>
      </Column>

      <Column gap="s">
        <Label>Rep range</Label>
        <Card>
          <Stepper
            label="Fewest reps"
            value={range[0]}
            min={1}
            max={range[1]}
            onChange={(v) => v !== null && setRange([v, range[1]])}
            testID="create-rep-min"
          />
          <Stepper
            label="Most reps"
            value={range[1]}
            min={range[0]}
            max={99}
            onChange={(v) => v !== null && setRange([range[0], v])}
            testID="create-rep-max"
          />
        </Card>
      </Column>

      <Column gap="s">
        <Label>Equipment</Label>
        <ChoiceChips options={EQUIPMENT} value={equipment} onChange={setEquipment} testIDPrefix="create-equipment" />
      </Column>

      <Column gap="s">
        <Label>Main muscle</Label>
        <ChoiceChips options={CREATE_MUSCLES} value={muscleId} onChange={setMuscleId} testIDPrefix="create-muscle" />
        <Text variant="small" tone="muted" testID="create-lower-body">
          {muscleLabel(muscleId)}: {isLowerBody(muscleId) ? 'lower body' : 'upper body'}
        </Text>
      </Column>

      <Column gap="s">
        {/* The name is at the top, off screen by now, so say here too why nothing was saved. */}
        {tried && error ? <Text variant="small">{error}</Text> : null}
        <Button title="Save exercise" onPress={save} testID="create-save" />
      </Column>
    </Screen>
  );
}
