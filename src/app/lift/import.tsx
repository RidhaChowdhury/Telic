import { router } from 'expo-router';
import { useState } from 'react';

import { workSets } from '@/domain/lifting';
import { readWorkoutLog, type ImportProblem, type ImportResult } from '@/domain/lifting/importLog';
import { matchLibrary } from '@/state/exercises';
import { pickTable } from '@/state/importFile';
import { useLogActions } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { Button, Card, Column, Hairline, ImportIcon, Label, ListRow, Section, Text, ToggleRow } from '@/ui/kit';

type Step =
  | { at: 'start'; problem: string | null }
  | { at: 'reading' }
  | { at: 'review'; result: ImportResult }
  | { at: 'done'; workouts: number; routines: number };

const PROBLEM: Record<ImportProblem | 'unreadable', string> = {
  empty: 'There are no lifting sets in that file.',
  'not-a-workout-log': "That file isn't a workout log. In MacroFactor, choose Workout Log under Granular Export.",
  unreadable: "Telic couldn't read that file. Pick the CSV or Excel file MacroFactor saved.",
};

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const dayText = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** WK-1: MacroFactor's workout log becomes history and routines. Nothing is saved until the user says so. */
export default function ImportWorkouts() {
  const { current, addBulk } = useLogActions();
  const [step, setStep] = useState<Step>({ at: 'start', problem: null });
  const [withRoutines, setWithRoutines] = useState(true);

  const pick = async () => {
    setStep({ at: 'reading' });
    try {
      const file = await pickTable();
      if (!file) return setStep({ at: 'start', problem: null });
      const result = readWorkoutLog(file.rows, { match: matchLibrary, existing: current() });
      setStep(typeof result === 'string' ? { at: 'start', problem: PROBLEM[result] } : { at: 'review', result });
    } catch {
      setStep({ at: 'start', problem: PROBLEM.unreadable });
    }
  };

  const save = ({ sessions, routines, customExercises }: ImportResult) => {
    const kept = withRoutines ? routines : [];
    addBulk({ sessions, customExercises, routines: kept });
    setStep({ at: 'done', workouts: sessions.length, routines: kept.length });
  };

  if (step.at === 'done') {
    return (
      <Screen>
        <Card testID="import-done">
          <Text variant="title">Imported</Text>
          <Text>
            {count(step.workouts, 'workout')}
            {step.routines > 0 ? ` and ${count(step.routines, 'routine')}` : ''} added. Your next targets start from them.
          </Text>
        </Card>
        <Button title="Done" testID="import-close" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (step.at === 'review') {
    const { sessions, routines, customExercises, alreadyImported, skippedRows } = step.result;
    if (sessions.length === 0) {
      return (
        <Screen>
          <Card testID="import-nothing-new">
            <Text variant="title">Nothing new</Text>
            <Text>
              {alreadyImported === 1
                ? 'The workout in this file is'
                : `All ${count(alreadyImported, 'workout')} in this file are`}{' '}
              already in Telic.
            </Text>
          </Card>
          <Button title="Done" testID="import-close" onPress={() => router.back()} />
        </Screen>
      );
    }
    const sets = sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + workSets(e.sets).length, 0), 0);
    return (
      <Screen>
        <Card testID="import-review">
          <Text variant="tileValue">{count(sessions.length, 'workout')}</Text>
          <Text tone="muted">
            {dayText(sessions[0]!.day)} to {dayText(sessions[sessions.length - 1]!.day)} · {count(sets, 'set')}
          </Text>
          {alreadyImported > 0 ? (
            <Text tone="muted">{count(alreadyImported, 'workout')} already in Telic, left as is.</Text>
          ) : null}
          {skippedRows > 0 ? (
            <Text tone="muted">{count(skippedRows, 'row')} without reps skipped, like cardio and timed holds.</Text>
          ) : null}
        </Card>
        {routines.length > 0 ? (
          <Card>
            <ToggleRow
              label="Add routines too"
              detail={routines.map((r) => r.name).join(', ')}
              value={withRoutines}
              onChange={setWithRoutines}
              testID="import-routines"
            />
          </Card>
        ) : null}
        {customExercises.length > 0 ? (
          <Section>
            <Label>Not in the library, added as your own</Label>
            <Column>
              <Hairline />
              {customExercises.map((e, i) => (
                <ListRow key={e.id} label={e.name} last={i === customExercises.length - 1} />
              ))}
            </Column>
          </Section>
        ) : null}
        <Button title={`Import ${count(sessions.length, 'workout')}`} testID="import-save" onPress={() => save(step.result)} />
        <Button title="Cancel" kind="secondary" onPress={() => setStep({ at: 'start', problem: null })} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Text variant="title">From MacroFactor</Text>
        <Text tone="muted">
          In MacroFactor, open More, then Data Management, Data Export and Granular Export. Choose Workout Log, export it, and
          save it to Files.
        </Text>
        <Text tone="muted">Telic reads the file on this phone. You see what it found before anything is added.</Text>
      </Card>
      {step.at === 'start' && step.problem ? (
        <Card testID="import-problem">
          <Text>{step.problem}</Text>
        </Card>
      ) : null}
      <Button
        title={step.at === 'reading' ? 'Reading' : 'Choose file'}
        icon={ImportIcon}
        disabled={step.at === 'reading'}
        testID="import-pick"
        onPress={() => void pick()}
      />
    </Screen>
  );
}
