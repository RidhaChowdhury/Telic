import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { dayKey } from '@/domain/dates';
import { upNext, type Program, type ProgramKind, withKind } from '@/domain/lifting';
import { newBlock } from '@/domain/lifting/programs';
import { useLog } from '@/state/LogContext';
import { newId, openSession } from '@/state/logStore';
import { useLifting } from '@/state/useLifting';
import { Screen } from '@/ui/components';
import { Button, Column, Field, Label, Text } from '@/ui/kit';
import { BlockPanel } from '@/ui/lift/program/BlockPanel';
import { DaysEditor } from '@/ui/lift/program/DaysEditor';
import { KindCards } from '@/ui/lift/program/KindCards';
import { ProgramList } from '@/ui/lift/program/ProgramList';
import { useNow } from '@/ui/lift/start/useNow';

/** The program: its name, how it runs, its days, its block, and the other programs. */
export default function ProgramEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, state, putProgram, removeProgram, updateLifting } = useLog();
  const { routines, session, startRoutine } = useLifting();
  const now = useNow();
  const starting = useRef(false);
  useEffect(() => {
    starting.current = false;
  }, [session]);

  const program = state.programs.find((p) => p.id === id);
  if (!ready) return <Screen>{null}</Screen>;
  if (!program) {
    return (
      <Screen>
        <Text variant="strong">This program is gone.</Text>
        <Button title="Back to Lift" testID="program-gone" onPress={() => router.replace('/lift')} />
      </Screen>
    );
  }

  const open = openSession(state);
  const today = dayKey(new Date(now));
  const next = upNext(program, routines, today);
  const activeId = state.programs.find((p) => p.id === state.lifting.activeProgramId)?.id ?? state.programs[0]!.id;
  // A running workout points at its day by number, so the numbers stay put until it ends.
  const locked = session?.program?.programId === program.id;

  const setKind = (kind: ProgramKind) => putProgram(withKind(program, kind));
  const create = () => {
    const made: Program = {
      id: newId(),
      name: `Program ${state.programs.length + 1}`,
      kind: 'rotation',
      days: [],
      position: 0,
      lastDay: null,
      block: null,
    };
    putProgram(made);
    router.replace(`/lift/program/${made.id}`);
  };
  const remove = () => {
    const rest = state.programs.filter((p) => p.id !== program.id);
    const target = rest.find((p) => p.id === activeId) ?? rest[0]!;
    updateLifting({ activeProgramId: target.id });
    router.replace(`/lift/program/${target.id}`);
    removeProgram(program.id);
  };
  const start = (routine: Parameters<typeof startRoutine>[0], dayIndex: number) => {
    if (starting.current || open) return;
    starting.current = true;
    startRoutine(routine, { program, dayIndex });
    router.push('/lift/workout');
  };

  return (
    <Screen>
      <Column gap="s">
        <Label>Name</Label>
        <Field
          label="Program name"
          value={program.name}
          onChangeText={(name) => putProgram({ ...program, name })}
          testID="program-name"
        />
      </Column>
      <Column gap="s">
        <Label>How it runs</Label>
        <KindCards kind={program.kind} weeks={program.block?.weeks ?? newBlock().weeks} onChange={setKind} />
      </Column>
      {program.kind === 'block' ? <BlockPanel program={program} routines={routines} onChange={putProgram} /> : null}
      <Column gap="s">
        <Label>Days</Label>
        {program.kind === 'list' ? (
          <Text variant="small" tone="muted">
            A routine list ignores the order. These days are used if you switch to a rotation or a block.
          </Text>
        ) : null}
        <DaysEditor
          program={program}
          routines={routines}
          upNextIndex={program.kind === 'list' ? null : (next?.dayIndex ?? null)}
          locked={locked}
          canStart={!open}
          onChange={putProgram}
          onStart={start}
          onCreateRoutine={() => router.push('/lift/routines')}
        />
      </Column>
      <Column gap="s">
        <Label>Programs</Label>
        <ProgramList
          programs={state.programs}
          current={program}
          activeId={activeId}
          onOpen={(pid) => router.replace(`/lift/program/${pid}`)}
          onMakeActive={() => updateLifting({ activeProgramId: program.id })}
          onCreate={create}
          onDelete={remove}
        />
      </Column>
    </Screen>
  );
}
