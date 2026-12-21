import { inUnit, stepperStep } from '@/domain/lifting';
import { toKg, type LiftSet, type WeightUnit, type WorkoutSession } from '@/domain/log';
import { Card, Column, Hairline, Label, Row, Stepper, Text } from '@/ui/kit';

/** Fix a typo after the fact: every finished work set, weight and reps. Nothing is reopened or saved to Health again. */
export function EditSets({
  session,
  unit,
  onChange,
}: {
  session: WorkoutSession;
  unit: WeightUnit;
  onChange: (next: WorkoutSession) => void;
}) {
  const patch = (e: number, s: number, change: Partial<LiftSet>) =>
    onChange({
      ...session,
      exercises: session.exercises.map((ex, i) =>
        i === e ? { ...ex, sets: ex.sets.map((x, j) => (j === s ? { ...x, ...change } : x)) } : ex,
      ),
    });

  return (
    <Card gap="m" testID="summary-edit-sets">
      <Label>Finished sets</Label>
      {session.exercises.map((ex, e) => {
        const rows = ex.sets.flatMap((set, s) => (set.done && set.kind !== 'warmup' ? [{ set, s }] : []));
        if (rows.length === 0) return null;
        return (
          <Column key={`${ex.name}-${e}`} gap="s">
            <Hairline />
            <Text variant="strong">{ex.name}</Text>
            {rows.map(({ set, s }, n) => (
              <Column key={s} gap="xs">
                <Text variant="small" tone="muted">{`Set ${n + 1}`}</Text>
                <Row gap="s">
                  <Column flex={1}>
                    <Stepper
                      label={`Weight, ${ex.name} set ${n + 1}`}
                      value={set.weightKg === null ? null : inUnit(set.weightKg, unit)}
                      step={stepperStep(unit)}
                      onChange={(v) => patch(e, s, { weightKg: v === null ? null : toKg(v, unit) })}
                      testID={`summary-set-weight-${e}-${s}`}
                    />
                  </Column>
                  <Column flex={1}>
                    <Stepper
                      label={`Reps, ${ex.name} set ${n + 1}`}
                      value={set.reps}
                      min={1}
                      onChange={(v) => patch(e, s, { reps: v })}
                      testID={`summary-set-reps-${e}-${s}`}
                    />
                  </Column>
                </Row>
              </Column>
            ))}
          </Column>
        );
      })}
    </Card>
  );
}
