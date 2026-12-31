import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import {
  bringBack,
  currentSet,
  doLater,
  exerciseHistory,
  formatSet,
  lastNote,
  liftKey,
  liftsLeft,
  linkedWith,
  panelFor,
  pastFor,
  removeLift,
  reopenSet,
  restoreLift,
  setsDone,
  shiftRest,
  shortNames,
  shownAfterRemoval,
  shownLift,
  skipLift,
  startLift,
  staysAfterRest,
  stopRest,
  tapDone,
  undoDone,
  workSets,
  type RemovedLift,
} from '@/domain/lifting';
import { changeDrop, changeReps, changeWeight, moveLift, moveUnit, setEffort, setNote, units } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';
import { LIBRARY, libraryExercise, recentLifts, similarLifts } from '@/state/exercises';
import { useLog } from '@/state/LogContext';
import type { Lifting } from '@/state/useLifting';
import { useLifting } from '@/state/useLifting';
import { useTimerNotice } from '@/state/useTimerNotice';
import { Column, Text } from '@/ui/kit';
import { WorkoutHeader } from '@/ui/lift/workout/Header';
import { LiftBar } from '@/ui/lift/workout/LiftBar';
import { LiftPage } from '@/ui/lift/workout/LiftPage';
import type { BarLift, LiftAction } from '@/ui/lift/workout/LiftUnit';
import { lastTime, numbering } from '@/ui/lift/workout/lines';
import type { HeadAction } from '@/ui/lift/workout/PageHead';
import { SetPanel, type SetPanelActions } from '@/ui/lift/workout/SetPanel';
import { AllLiftsSheet } from '@/ui/lift/workout/sheets/AllLiftsSheet';
import { FinishSheet } from '@/ui/lift/workout/sheets/FinishSheet';
import { HistorySheet } from '@/ui/lift/workout/sheets/HistorySheet';
import { HowToSheet } from '@/ui/lift/workout/sheets/HowToSheet';
import { MoreSheet } from '@/ui/lift/workout/sheets/MoreSheet';
import { NoteSheet } from '@/ui/lift/workout/sheets/NoteSheet';
import { TakenSheet } from '@/ui/lift/workout/sheets/TakenSheet';
import { UndoBar } from '@/ui/lift/workout/UndoBar';
import { saveOpen, settle } from '@/ui/lift/workout/settle';
import { useKeepScreenOn } from '@/ui/lift/workout/useKeepScreenOn';
import { useKeyboardUp } from '@/ui/lift/workout/useKeyboardUp';
import { useRest } from '@/ui/lift/workout/useRest';
import { useTodayBand } from '@/ui/lift/workout/useTodayBand';
import { usePalette } from '@/ui/theme';

/** The empty workout whose picker has opened. Kept outside the screen, or leaving and coming back would open it again. */
let pickerOpenedFor: string | null = null;

/** The sheet that is open, and the lift it is about. It keeps its own lift, so a page that changes by itself never switches it. */
type Open =
  | { readonly kind: 'all' }
  | { readonly kind: 'finish' }
  | { readonly kind: Exclude<HeadAction, 'name'>; readonly key: string }
  | null;

interface Gone {
  readonly removed: RemovedLift;
  /** It was on screen, and this lift took its place: Undo goes back to it only from there. */
  readonly then: string | null | undefined;
}

/** A tap this soon after the panel changed was meant for what was there before. */
const SETTLE_MS = 400;

/** How many workouts back a lift is looked up: for what it was last time, and what was said about its weight. */
const LOOK_BACK = 5;

/** The time of a tap. Only for event handlers. */
const clockMs = () => Date.now();

export default function LiftWorkout() {
  const lifting = useLifting();
  const ready = useLog((s) => s.ready);
  const sessions = useLog((s) => s.log.sessions);
  const [leaving, setLeaving] = useState(false);
  // While the open workout loads from storage there is no session yet. Don't send the user away.
  if (!ready || leaving) return null;
  if (!lifting.session) return <Redirect href="/lift" />;
  return (
    <Workout
      key={lifting.session.id}
      lifting={lifting}
      newest={lifting.session}
      sessions={sessions}
      onLeaving={() => setLeaving(true)}
    />
  );
}

const historyHref = (id: string | undefined, name: string) =>
  id ? (`/lift/exercise/${id}` as const) : (`/lift/exercise/by-name?name=${encodeURIComponent(name)}` as const);

const at = (s: WorkoutSession, key: string) => s.exercises.findIndex((e) => liftKey(e) === key);

function Workout({
  lifting,
  newest,
  sessions,
  onLeaving,
}: {
  lifting: Lifting;
  newest: WorkoutSession;
  sessions: readonly WorkoutSession[];
  onLeaving: () => void;
}) {
  useKeepScreenOn();
  const { unit, settings, update } = lifting;
  const customExercises = useLog((s) => s.log.customExercises);
  const notice = useTimerNotice();
  const band = useTodayBand();
  const clock = useRest(lifting);
  const typing = useKeyboardUp();
  const p = usePalette();

  /** A lift the user went to look at. Null: follow the workout. */
  const [browsed, setBrowsed] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Open>(null);
  const [gone, setGone] = useState<readonly Gone[]>([]);
  /** The set that was tapped Done without reps. */
  const [asking, setAsking] = useState<string | null>(null);
  /** The lift being swapped in the picker. */
  const [swapping, setSwapping] = useState<string | null>(null);

  // A rest that ends by itself waits for the finger to come up, so nothing moves under it.
  const [touching, setTouching] = useState(false);
  const [session, setSession] = useState(newest);
  const endedAlone = session.rest && !newest.rest && session.exercises === newest.exercises;
  if (session !== newest && !(touching && endedAlone)) {
    setSession(newest);
    if (session.rest && session.rest.startedAt !== newest.rest?.startedAt && !staysAfterRest(newest, browsed)) setBrowsed(null);
    if (swapping && newest.exercises.find((e) => liftKey(e) === swapping)?.swappedFor) {
      setSwapping(null);
      setBrowsed(null);
    }
  }

  const { exercises } = session;
  const empty = exercises.length === 0;
  const shown = shownLift(session, browsed);
  const lift = exercises[shown];
  const panel = panelFor(session, shown);
  const todo = panel.kind === 'set' ? panel.at : panel.kind === 'rest' && panel.next?.exercise === shown ? panel.next : null;
  const dropping = todo ? !!exercises[todo.exercise]!.sets[todo.set]!.dropping : false;
  const panelId = `${panel.kind}-${lift ? liftKey(lift) : ''}-${todo?.set ?? ''}${dropping ? '-drop' : ''}`;

  const changedAt = useRef(0);
  useEffect(() => {
    changedAt.current = Date.now();
  }, [panelId]);
  const tooSoon = () => clockMs() - changedAt.current < SETTLE_MS;

  // A workout that was just started empty opens the picker, once. Removing the last lift does not.
  const [startedEmpty] = useState(() => newest.exercises.length === 0 && Date.now() - Date.parse(newest.startedAt) < 15000);
  useEffect(() => {
    if (!startedEmpty || pickerOpenedFor === newest.id) return;
    pickerOpenedFor = newest.id;
    router.push('/lift/picker?for=workout');
  }, [startedEmpty, newest.id]);

  // iOS can end the app while it is at the back, so a number that is still being typed is saved on the way there.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') saveOpen();
    });
    return () => sub.remove();
  }, []);

  // The last times each lift was done, found again only when the lifts or the history change.
  const lifts = exercises.map((e) => e.exerciseId ?? e.name).join('|');
  const history = useMemo(
    () =>
      exercises.map((e) =>
        pastFor(sessions, e, { excludeId: session.id })
          .slice(0, LOOK_BACK)
          .map((x) => x.exercise),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, session.id, lifts],
  );
  const past = workSets(history[shown]?.[0]?.sets ?? []);
  const oldNotes = useMemo(
    () => exercises.map((e) => lastNote(sessions, e, session.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, session.id, lifts],
  );
  const noteOf = (i: number) => {
    const own = exercises[i]!.note;
    const text = own ?? oldNotes[i];
    return text ? { text, today: own !== undefined } : null;
  };

  // ----- moving between lifts

  /** Shows a lift. The one the workout is on anyway is followed, not browsed. */
  const show = (s: WorkoutSession, key: string | null) => {
    const own = s.exercises[shownLift(s)];
    setBrowsed(key === null || (own && liftKey(own) === key) ? null : key);
  };
  const go = (key: string) =>
    settle(() => {
      setSheet(null);
      show(session, key);
    });
  const openSheet = (next: Open) => settle(() => setSheet(next));

  // ----- sorting and removing

  const sort = (key: string, to: number) =>
    update((s) => {
      const from = units(s.exercises).findIndex((u) => u.includes(at(s, key)));
      return from < 0 ? s : moveUnit(s, from, to);
    });
  const remove = (key: string) => {
    const now = Date.now();
    let out: ReturnType<typeof removeLift> | null = null;
    let place = -1;
    update((s) => {
      place = at(s, key);
      if (place < 0) return s;
      out = removeLift(s, place, settings, now);
      return out.session;
    });
    const done = out as ReturnType<typeof removeLift> | null;
    if (!done?.removed) return;
    const removed = done.removed;
    const onScreen = lift ? liftKey(lift) === key : false;
    const then = onScreen ? shownAfterRemoval(done.session, place) : undefined;
    if (then !== undefined) show(done.session, then);
    setGone((g) => [...g, { removed, then }]);
    setSheet((o) => (o && 'key' in o && o.key === key ? null : o));
  };
  const undo = () => {
    const last = gone.at(-1);
    if (!last) return;
    const now = Date.now();
    let back: WorkoutSession | null = null;
    update((s) => (back = restoreLift(s, last.removed, now)));
    setGone(gone.slice(0, -1));
    const here = lift ? liftKey(lift) : null;
    if (back && last.then === here) show(back, liftKey(last.removed.lift));
  };
  const forget = useCallback(() => setGone([]), []);
  const act = (key: string, action: LiftAction) => {
    if (action === 'remove') remove(key);
    else update((s) => (at(s, key) < 0 ? s : moveLift(s, at(s, key), action === 'earlier' ? -1 : 1)));
  };

  // ----- finishing

  const leave = () => settle(() => (router.canGoBack() ? router.back() : router.replace('/lift')));
  const finishNow = () => {
    onLeaving();
    const id = lifting.finish();
    if (id) router.replace(`/lift/summary/${id}`);
  };
  const requestFinish = () =>
    settle(() => {
      // A set that was opened again counts as done, and is still something to do: then it asks first.
      if (setsDone(session).done > 0 && liftsLeft(session).length === 0) finishNow();
      else setSheet({ kind: 'finish' });
    });
  const discard = () => {
    onLeaving();
    lifting.discard();
    router.replace('/lift');
  };
  const add = () => settle(() => router.push('/lift/picker?for=workout'));

  // ----- the panel

  const isDrop = (s: WorkoutSession, e: number, j: number) => !!s.exercises[e]?.sets[j]?.dropping;
  /** A number can be saved a moment after its lift was removed or moved. It never lands on another one. */
  const onSameLift = (s: WorkoutSession, i: number) =>
    !!s.exercises[i] && !!exercises[i] && liftKey(s.exercises[i]) === liftKey(exercises[i]);
  const actions: SetPanelActions = {
    weight: (to, kg) =>
      update((s) => {
        if (!onSameLift(s, to.exercise)) return s;
        return isDrop(s, to.exercise, to.set) ? changeDrop(s, to, { weightKg: kg }) : changeWeight(s, to, kg, settings, unit);
      }),
    reps: (to, reps) => {
      setAsking(null);
      update((s) => {
        if (!onSameLift(s, to.exercise)) return s;
        return isDrop(s, to.exercise, to.set) ? changeDrop(s, to, { reps }) : changeReps(s, to, reps, settings, unit);
      });
    },
    done: () => {
      if (panel.kind !== 'set' || tooSoon()) return;
      const to = panel.at;
      settle(() => {
        let missing = false;
        const now = Date.now();
        update((s) => {
          const next = tapDone(s, to, dropping ? 'drop' : 'set', settings, now);
          missing = next === null;
          return next ?? s;
        });
        setAsking(missing ? panelId : null);
        if (!missing) setBrowsed(null);
      });
    },
    undoDone: (to) =>
      settle(() => {
        update((s) => undoDone(s, to));
        setAsking(null);
        setBrowsed(null);
      }),
    effort: (to, rir) => update((s) => setEffort(s, to, rir)),
    shiftRest: (sec) => {
      const now = clockMs();
      update((s) => shiftRest(s, sec, now));
    },
    openRest: () => router.push('/lift/rest'),
    start: (exercise) => {
      if (tooSoon()) return;
      update((s) => (exercise === null ? stopRest(s) : startLift(s, exercise)));
      setBrowsed(null);
    },
    bringBack: () => {
      update((s) => bringBack(s, shown));
      setBrowsed(null);
    },
    add,
    finish: requestFinish,
  };

  // ----- what the bar and the panel show

  const labels = shortNames(exercises.map((e) => e.name));
  const due = currentSet(session)?.exercise ?? null;
  const bar: BarLift[][] = units(exercises).map((u) =>
    u.map((i) => {
      const e = exercises[i]!;
      const work = workSets(e.sets);
      return {
        key: liftKey(e),
        index: i,
        name: e.name,
        label: labels[i]!,
        done: work.filter((s) => s.done).length,
        total: work.length,
        skipped: !!e.skipped,
        shown: i === shown,
        turn: i === due,
      };
    }),
  );
  const number = todo && lift ? numbering(lift)[todo.set] : undefined;
  const last = number?.kind === 'work' ? lastTime(past, number.n - 1, unit) : null;
  const openHistory = (i: number) => router.push(historyHref(exercises[i]!.exerciseId, exercises[i]!.name));

  const onHead = (action: HeadAction) => {
    if (!lift) return;
    if (action === 'name') settle(() => openHistory(shown));
    else openSheet({ kind: action, key: liftKey(lift) });
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: p.page }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={{ flex: 1 }}
          onTouchStart={() => {
            if (session.rest) setTouching(true);
          }}
          onTouchEnd={() => setTouching(false)}
          onTouchCancel={() => setTouching(false)}
        >
          <WorkoutHeader session={session} onLeave={leave} onFinish={requestFinish} />
          {notice ? (
            <Text variant="small" tone="muted" paddingHorizontal="m" paddingBottom="s">
              {notice}
            </Text>
          ) : null}
          {lift ? (
            <LiftPage
              index={shown}
              count={exercises.length}
              id={liftKey(lift)}
              exercise={lift}
              now={todo}
              past={past}
              unit={unit}
              askEffort={settings.askEffort}
              effortScale={settings.effortScale ?? 'rpe'}
              typing={typing}
              restSec={lift.plan ? (lift.plan.restSec ?? settings.restSec[lift.plan.liftType]) : null}
              partners={linkedWith(exercises, shown)
                .filter((i) => i !== shown)
                .map((i) => exercises[i]!.name)}
              note={noteOf(shown)}
              onHead={onHead}
              onSwipe={(step) => go(liftKey(exercises[shown + step]!))}
              onReopen={(set) =>
                settle(() => {
                  update((s) => reopenSet(s, { exercise: shown, set }));
                  setBrowsed(null);
                })
              }
              onEffort={(set, rir) => actions.effort({ exercise: shown, set }, rir)}
            />
          ) : (
            <Column flex={1} />
          )}
          {gone.length ? (
            <UndoBar name={gone.at(-1)!.removed.lift.name} count={gone.length} onUndo={undo} onGone={forget} />
          ) : null}
          <SetPanel
            state={panel}
            session={session}
            shown={shown}
            band={band}
            unit={unit}
            settings={settings}
            last={last}
            history={history[shown] ?? []}
            typing={typing}
            clock={clock}
            needReps={asking !== null && asking === panelId}
            actions={actions}
          />
          {typing ? null : (
            <LiftBar
              units={bar}
              band={band}
              onAll={() => openSheet({ kind: 'all' })}
              onPress={go}
              onAction={act}
              onSort={sort}
              onRemove={remove}
            />
          )}
        </View>
      </KeyboardAvoidingView>
      {renderSheet()}
    </GestureHandlerRootView>
  );

  function renderSheet() {
    if (!sheet) return null;
    const close = () => setSheet(null);
    if (sheet.kind === 'all') {
      return (
        <AllLiftsSheet
          session={session}
          shown={empty ? -1 : shown}
          unit={unit}
          onClose={close}
          onPress={go}
          onSort={sort}
          onAction={act}
          onAdd={add}
          onDiscard={discard}
        />
      );
    }
    if (sheet.kind === 'finish')
      return <FinishSheet session={session} onClose={close} onPress={go} onFinish={finishNow} onDiscard={discard} />;

    const { key } = sheet;
    const i = at(session, key);
    const e = exercises[i];
    if (!e) return null;
    switch (sheet.kind) {
      case 'more':
        return (
          <MoreSheet
            session={session}
            index={i}
            unit={unit}
            settings={settings}
            onClose={close}
            onChange={(edit) => update((s) => (at(s, key) < 0 ? s : edit(s)))}
            onRemove={() => remove(key)}
          />
        );
      case 'taken': {
        const exercise = e.exerciseId ? lifting.find(e.exerciseId) : null;
        const recent = recentLifts(sessions);
        const best = new Map(recent.map((r) => [r.exerciseId, r.best]));
        const similar = exercise
          ? similarLifts(exercise, [...LIBRARY, ...customExercises], {
              recentIds: recent.map((r) => r.exerciseId),
              not: exercises.flatMap((x) => x.exerciseId ?? []),
            })
          : [];
        const then = (edit: (s: WorkoutSession, i: number) => WorkoutSession) => () => {
          update((s) => (at(s, key) < 0 ? s : edit(s, at(s, key))));
          setBrowsed(null);
          close();
        };
        return (
          <TakenSheet
            session={session}
            index={i}
            short={labels[i]!}
            similar={similar.map((x) => {
              const b = best.get(x.id);
              return { lift: x, last: b ? formatSet(b, unit) : null };
            })}
            onClose={close}
            onLater={then(doLater)}
            onSkip={then(skipLift)}
            onSwap={(id) => {
              lifting.addToWorkout([id], i);
              setBrowsed(null);
              close();
            }}
            onSearch={() => {
              setSwapping(key);
              close();
              router.push(`/lift/picker?for=workout&replace=${i}`);
            }}
          />
        );
      }
      case 'note':
        return (
          <NoteSheet
            name={e.name}
            text={noteOf(i)?.text ?? ''}
            onClose={close}
            onSave={(text) => {
              update((s) => (at(s, key) < 0 ? s : setNote(s, at(s, key), text)));
              close();
            }}
          />
        );
      case 'history':
        return (
          <HistorySheet
            name={e.name}
            rows={exerciseHistory(sessions, { exerciseId: e.exerciseId, name: e.name })}
            unit={unit}
            onClose={close}
            onAll={() => openHistory(i)}
          />
        );
      case 'how':
        return (
          <HowToSheet
            name={e.name}
            exerciseId={e.exerciseId}
            steps={e.exerciseId ? (libraryExercise(e.exerciseId)?.instructions ?? []) : []}
            onClose={close}
            onHistory={() => setSheet({ kind: 'history', key })}
          />
        );
    }
  }
}
