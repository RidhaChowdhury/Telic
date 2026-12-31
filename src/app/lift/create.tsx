import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { LIFT_TYPE_LABEL, REP_RANGE, type LiftType } from '@/domain/lifting';
import { KITS, type Kit } from '@/state/exercises';
import { newId } from '@/state/logStore';
import { useLog, useLogActions } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { Button, Card, Column, DoneIcon, Field, Hairline, Icon, Label, ListRow, Row, Stepper, Text } from '@/ui/kit';
import { ChoiceChips } from '@/ui/lift/picker/ChoiceChips';
import { buildExercise, CREATE_MUSCLES, missing, nameError, type OwnMuscle } from '@/ui/lift/picker/createExercise';
import { HeaderButton } from '@/ui/lift/picker/HeaderButton';
import { size } from '@/ui/tokens';

const TYPES: readonly LiftType[] = ['compound', 'two-muscle', 'isolation'];

function RepRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Row alignItems="center" flexWrap="wrap" columnGap="m">
      <Text flexGrow={1}>{label}</Text>
      <Column width={size.tap * 4}>{children}</Column>
    </Row>
  );
}

/** A lift of your own: name, equipment, main muscle, type and rep range. Goes back to the picker with it picked. */
export default function CreateLift() {
  const params = useLocalSearchParams<{ name?: string; for?: string; id?: string; replace?: string }>();
  const customExercises = useLog((s) => s.log.customExercises);
  const { putExercise } = useLogActions();
  const [name, setName] = useState(params.name ?? '');
  const [equipment, setEquipment] = useState<Kit | null>(null);
  const [muscle, setMuscle] = useState<OwnMuscle | null>(null);
  const [liftType, setLiftType] = useState<LiftType>('two-muscle');
  const [range, setRange] = useState<readonly [number, number]>(REP_RANGE['two-muscle']);
  const [tried, setTried] = useState(false);

  const input = { name, liftType, repMin: range[0], repMax: range[1], equipment, muscle };
  const left = missing(input, customExercises);
  // A name that is taken shows while typing. An empty one is only wrong once they try to save.
  const nameWrong = tried || name.trim() ? nameError(name, customExercises) : null;

  const pickType = (t: LiftType) => {
    setLiftType(t);
    setRange(REP_RANGE[t]);
  };

  const save = () => {
    setTried(true);
    const lift = left.length ? null : buildExercise(input, `custom-${newId()}`);
    if (!lift) return;
    putExercise(lift);
    const back = { for: params.for, id: params.id, replace: params.replace, created: lift.id };
    router.dismissTo({
      pathname: '/lift/picker',
      params: Object.fromEntries(Object.entries(back).filter(([, v]) => v !== undefined)),
    });
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Create a lift',
          headerLeft: () => <HeaderButton testID="create-cancel" label="Cancel" onPress={() => router.back()} />,
        }}
      />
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
        {nameWrong ? (
          <Text variant="small" testID="create-error" role="alert">
            {nameWrong}
          </Text>
        ) : null}
      </Column>

      <Column gap="s">
        <Label>Equipment</Label>
        <ChoiceChips options={KITS} value={equipment} onChange={setEquipment} testIDPrefix="create-kit" />
      </Column>

      <Column gap="s">
        <Label>Main muscle</Label>
        <ChoiceChips options={CREATE_MUSCLES} value={muscle} onChange={setMuscle} testIDPrefix="create-muscle" />
      </Column>

      <Column gap="s">
        <Label>Lift type</Label>
        <Column>
          <Hairline />
          {TYPES.map((t, i) => (
            <ListRow
              key={t}
              testID={`create-type-${t}`}
              label={LIFT_TYPE_LABEL[t]}
              detail={`${REP_RANGE[t][0]} to ${REP_RANGE[t][1]} reps`}
              onPress={() => pickType(t)}
              trailing={t === liftType ? <Icon icon={DoneIcon} label="Selected" /> : undefined}
              last={i === TYPES.length - 1}
            />
          ))}
        </Column>
      </Column>

      <Column gap="s">
        <Label>Rep range</Label>
        <Card>
          <RepRow label="Fewest">
            <Stepper
              label="Fewest reps"
              value={range[0]}
              min={1}
              max={range[1]}
              onChange={(v) => v !== null && setRange([v, range[1]])}
              testID="create-rep-min"
            />
          </RepRow>
          <RepRow label="Most">
            <Stepper
              label="Most reps"
              value={range[1]}
              min={range[0]}
              max={99}
              onChange={(v) => v !== null && setRange([range[0], v])}
              testID="create-rep-max"
            />
          </RepRow>
        </Card>
      </Column>

      <Column gap="s">
        {/* What is missing may be off screen by now, so say it here too. */}
        {tried && left.length ? (
          <Column role="alert" gap="hair">
            {left.map((what) => (
              <Text key={what} variant="small">
                {what}
              </Text>
            ))}
          </Column>
        ) : null}
        <Button title="Save lift" onPress={save} testID="create-save" />
      </Column>
    </Screen>
  );
}
