import { router } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';

import { dayKey } from '@/domain/dates';
import { blockPhase, upNext, weekStrip, type Routine } from '@/domain/lifting';
import { endBlock, sessionPreview, startAnotherBlock } from '@/domain/lifting/programEdit';
import { useLifting } from '@/state/useLifting';
import { useLog, useLogActions } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { Screen } from '@/ui/components';
import { AddIcon, Column, Hairline, ImportIcon, LiftIcon, ListRow, ProgramIcon } from '@/ui/kit';
import { BlockFinishedCard, InProgressCard, NoDaysCard, NoRoutinesCard, OtherSessionCard } from '@/ui/lift/start/SessionCards';
import { RoutineList } from '@/ui/lift/start/RoutineList';
import { UpNextCard } from '@/ui/lift/start/UpNextCard';
import { useNow } from '@/ui/lift/start/useNow';
import { WeekStrip } from '@/ui/lift/start/WeekStrip';
import { KIND_NAME } from '@/ui/lift/program/labels';
import { useTodayBand } from '@/ui/lift/workout/useTodayBand';

/** WK-1: today's session is one tap away. */
export default function LiftStart() {
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  const { putProgram } = useLogActions();
  const { program, routines, session, settings, seed, startRoutine, startEmpty } = useLifting();
  const now = useNow();
  const band = useTodayBand();
  const today = dayKey(new Date(now));
  const open = openSession({ sessions });

  // The starter split is added once, the first time Lift is opened.
  const seeded = useRef(false);
  useEffect(() => {
    if (ready && !seeded.current) {
      seeded.current = true;
      seed();
    }
  }, [ready, seed]);

  // A second tap before the new workout shows would otherwise start it twice.
  const starting = useRef(false);
  useEffect(() => {
    starting.current = false;
  }, [session]);
  const go = (start: () => void) => {
    if (starting.current || open) return;
    starting.current = true;
    start();
    router.push('/lift/workout');
  };

  const finished = useMemo(
    () => sessions.filter((s) => s.kind === 'lift' && s.endedAt !== null).map((s) => ({ day: s.day, title: s.title })),
    [sessions],
  );

  if (!ready || (!settings.seeded && !program)) return <Screen>{null}</Screen>;

  const next = program ? upNext(program, routines, today) : null;
  const finishedBlock = program?.kind === 'block' && !!program.block && blockPhase(program.block) === 'finished';
  const from =
    (r: Routine, dayIndex: number, lighter = false) =>
    () =>
      program && startRoutine(r, { program, dayIndex }, { lighter });

  let main;
  if (session) main = <InProgressCard session={session} now={now} />;
  else if (open) main = <OtherSessionCard session={open} />;
  else if (routines.length === 0) main = <NoRoutinesCard />;
  else if (!program || program.kind === 'list')
    main = <RoutineList routines={routines} onStart={(r) => go(() => startRoutine(r))} />;
  else if (finishedBlock) {
    main = (
      <BlockFinishedCard
        onAnother={() => putProgram(startAnotherBlock(program))}
        onRotation={() => putProgram(endBlock(program))}
      />
    );
  } else if (!next) main = <NoDaysCard programId={program.id} />;
  else {
    main = (
      <UpNextCard
        program={program}
        next={next}
        preview={sessionPreview(next.routine, program, settings)}
        onStart={() => go(from(next.routine, next.dayIndex))}
        onStartLighter={band === 'recover' && !next.restToday ? () => go(from(next.routine, next.dayIndex, true)) : null}
      />
    );
  }

  return (
    <Screen>
      {main}
      {program?.kind === 'rotation' && next ? (
        <WeekStrip days={weekStrip(program, routines, finished, today)} today={today} />
      ) : null}
      <Column>
        <Hairline />
        <Column testID="lift-all-routines">
          <ListRow
            icon={LiftIcon}
            label="All routines"
            detail={`${routines.length} ${routines.length === 1 ? 'routine' : 'routines'}`}
            chevron
            onPress={() => router.push('/lift/routines')}
          />
        </Column>
        {program ? (
          <Column testID="lift-program">
            <ListRow
              icon={ProgramIcon}
              label="Program"
              detail={`${program.name} · ${KIND_NAME[program.kind]}`}
              chevron
              onPress={() => router.push(`/lift/program/${program.id}`)}
            />
          </Column>
        ) : null}
        <Column testID="lift-import">
          <ListRow
            icon={ImportIcon}
            label="Import"
            detail="MacroFactor"
            chevron
            last={!!open}
            onPress={() => router.push('/lift/import')}
          />
        </Column>
        {open ? null : (
          <Column testID="lift-empty">
            <ListRow icon={AddIcon} label="Empty workout" chevron last onPress={() => go(startEmpty)} />
          </Column>
        )}
      </Column>
    </Screen>
  );
}
