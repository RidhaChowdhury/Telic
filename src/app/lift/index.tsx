import { router, Stack } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';

import { dayKey } from '@/domain/dates';
import { blockPhase } from '@/domain/lifting';
import type { Ready } from '@/domain/lifting/day';
import { endBlock, startAnotherBlock } from '@/domain/lifting/programEdit';
import { useLiftDay, useLifting, useLiftLog } from '@/state/useLifting';
import { useLog, useLogActions } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { Screen } from '@/ui/components';
import { AddIcon, Column, Hairline, ImportIcon, LiftIcon, ListRow, ProgramIcon } from '@/ui/kit';
import { HeaderButton } from '@/ui/lift/HeaderButton';
import { DoneCard, OutReasons, PausedReason, RestCard, TrainingCard } from '@/ui/lift/start/DayCards';
import {
  BlockFinishedCard,
  InProgressCard,
  NoDaysCard,
  NoPlanCard,
  NoRoutinesCard,
  OtherSessionCard,
} from '@/ui/lift/start/SessionCards';
import { RoutineList } from '@/ui/lift/start/RoutineList';
import { useNow } from '@/ui/lift/start/useNow';
import { WeekStrip } from '@/ui/lift/start/WeekStrip';
import { KIND_NAME } from '@/ui/lift/program/labels';
import { useTodayBand } from '@/ui/lift/workout/useTodayBand';

/** Lift opens on today: the workout with one Start, a rest day, a finished day, or no plan yet. */
export default function LiftStart() {
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  const { putProgram } = useLogActions();
  const { program, routines, session, settings, seed, buildPlan, startRoutine, startEmpty } = useLifting();
  const now = useNow();
  const band = useTodayBand();
  const today = dayKey(new Date(now));
  const log = useLiftLog(today);
  const day = useLiftDay(log);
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

  const history = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <HeaderButton title="History" onPress={() => router.push('/lift/history')} testID="lift-open-history" />
        ),
      }}
    />
  );
  if (!ready || (!settings.seeded && !program)) return <Screen>{history}</Screen>;

  const start = (r: Ready, lighter = false) =>
    go(() =>
      startRoutine(r.routine, program && r.dayIndex !== null ? { program, dayIndex: r.dayIndex } : undefined, { lighter }),
    );
  // What hurts is the coach's, so that is where it is explained.
  const toCoach = () => router.dismissTo('/coach');
  const list = <RoutineList routines={routines} log={log} onStart={(r) => go(() => startRoutine(r))} onHurting={toCoach} />;
  const noPlan = !open && !day.planned && !program;

  /** Nothing is planned: a way to change that. */
  const unplanned = () => {
    if (!program) {
      return (
        <>
          <NoPlanCard onBuild={() => router.push(`/lift/program/${buildPlan()}`)} onEmpty={() => go(startEmpty)} />
          {routines.length ? list : null}
        </>
      );
    }
    if (routines.length === 0) return <NoRoutinesCard />;
    if (program.kind === 'list') return list;
    if (program.block && program.kind === 'block' && blockPhase(program.block) === 'finished') {
      return (
        <BlockFinishedCard
          onAnother={() => putProgram(startAnotherBlock(program))}
          onRotation={() => putProgram(endBlock(program))}
        />
      );
    }
    return <NoDaysCard programId={program.id} />;
  };

  const rest = (title: string | null, why?: ReactNode) => (
    <RestCard day={day} today={today} title={title} onStart={() => day.ready && start(day.ready)} onHurting={toCoach}>
      {why}
    </RestCard>
  );
  const { ready: workout } = day;

  let main;
  if (session) main = <InProgressCard session={session} now={now} />;
  else if (open) main = <OtherSessionCard session={open} />;
  else if (!day.planned) main = unplanned();
  else if (day.kind === 'training' && workout) {
    main = (
      <TrainingCard
        program={program}
        ready={workout}
        onStart={() => start(workout)}
        onStartLighter={band === 'recover' ? () => start(workout, true) : null}
        onHurting={toCoach}
      />
    );
  } else if (day.out) main = rest('No lifting today', <OutReasons out={day.out} onHurting={toCoach} />);
  else if (day.kind === 'paused') main = rest('Your plan waits', <PausedReason />);
  else main = rest(day.kind === 'done' ? null : 'Rest day');

  return (
    <Screen>
      {history}
      {open
        ? null
        : day.done.map((s, i) => (
            <DoneCard
              key={s.id}
              session={s}
              primary={i === 0 && day.planned && day.kind === 'done'}
              onOpen={() => router.push({ pathname: '/lift/summary/[id]', params: { id: s.id, from: 'past' } })}
            />
          ))}
      {main}
      {day.week ? <WeekStrip days={day.week} today={today} /> : null}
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
            last={!!open || noPlan}
            onPress={() => router.push('/lift/import')}
          />
        </Column>
        {open || noPlan ? null : (
          <Column testID="lift-empty">
            <ListRow icon={AddIcon} label="Empty workout" chevron last onPress={() => go(startEmpty)} />
          </Column>
        )}
      </Column>
    </Screen>
  );
}
