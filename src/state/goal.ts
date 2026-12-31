import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import {
  fitsRecords,
  goalInForce,
  goalRecords,
  loadSetup,
  saveSetup,
  sportList,
  targetInForce,
  usualWeek,
  type Goal,
  type Sports,
  type Week,
} from '@/data/goal';
import { dayKey } from '@/domain/dates';
import {
  answered,
  draftOf,
  factsOf,
  fitted,
  goalToStore,
  LIFT_DAYS,
  liftingDays,
  MOST_LIFT_DAYS,
  moved,
  newDraft,
  NO_WEEK,
  outlookOf,
  profileOf,
  refused,
  SPORTS,
  stepsOf,
  stepsToChange,
  withDirection,
  withWatch,
  type Direction,
  type Draft,
  type Facts,
  type Outlook,
  type Part,
  type Step,
  type Watch,
  type WeekDraft,
} from '@/domain/goal';
import type { Intensity, Profile } from '@/domain/log';

import { useLog, useLogActions } from './LogContext';
import { newId, type LogState } from './logStore';

/** Where "How do you train?" stands: the two ways, one of them, or one day of a week of one's own (Monday is 0). */
export type TrainView = 'ways' | 'suggest' | 'own' | number;

interface Setup {
  /** Null while no setup is under way. */
  readonly draft: Draft | null;
  readonly step: Step;
  /** The one part of a goal that is being changed. Null while every step is asked. */
  readonly part: Part | null;
  /** A goal that is in force is being changed, so the read-back shows it behind the new one. */
  readonly changing: boolean;
  /** The usual settings were asked for, and only the weight is still missing. */
  readonly usual: boolean;
  readonly train: TrainView;
}
interface Stored extends Setup {
  /** The setup that was left half way has been looked for. */
  readonly loaded: boolean;
  /** The goal was set a moment ago, and its finished screen is up. */
  readonly done: boolean;
}

const IDLE: Setup = { draft: null, step: 'direction', part: null, changing: false, usual: false, train: 'ways' };
const useSetup = create<Stored>(() => ({ ...IDLE, loaded: false, done: false }));
const put = (next: Partial<Stored>) => useSetup.setState(next);

// Kept beside the log, so that a setup left half way opens at the same step.
useSetup.subscribe((s, before) => {
  if (!s.loaded || (s.draft === before.draft && s.step === before.step && s.part === before.part && s.train === before.train))
    return;
  const { draft, step, part, changing, usual, train } = s;
  void saveSetup(draft ? { draft, step, part, changing, usual, train } : null);
});

const STEPS: readonly Step[] = ['direction', 'weigh', 'land', 'room', 'watch', 'pace', 'gap', 'train', 'voice', 'readback'];

/** What was saved is taken only as far as it still makes sense. Anything else starts again from the first step. */
function restored(saved: unknown, voice: Intensity): Setup | null {
  if (!saved || typeof saved !== 'object') return null;
  const s = saved as Partial<Setup>;
  if (!s.draft || typeof s.draft !== 'object' || !STEPS.includes(s.step as Step)) return null;
  const draft: Draft = { ...newDraft(voice), ...s.draft, week: { ...NO_WEEK, ...(s.draft.week ?? {}) } };
  const train = s.train === 'suggest' || s.train === 'own' ? s.train : 'ways';
  return { draft, step: s.step as Step, part: s.part ?? null, changing: !!s.changing, usual: !!s.usual, train };
}

const LIFT = 'lift';
const session = (title: string, fixed: boolean) => ({
  sportId: LIFT,
  title,
  style: null,
  minutes: null,
  distanceKm: null,
  grade: null,
  routineId: null,
  fixed,
});

/** The week as it is stored. A day somebody placed themselves is fixed, one Telic spread out is not. */
function weekToStore(week: WeekDraft, before: Week | null): Week | undefined {
  const days = liftingDays(week);
  if (week.way === 'none' || days.length === 0) return undefined;
  const own = week.way === 'own';
  const lifting = new Map(days.map((d) => [d.day, session(d.name ?? 'Lifting', own)]));
  // What other screens put on a day stays there. Only the lifting of a week is set here.
  const kept = before?.mode === 'weekdays' && before.days.length === 7 ? before.days : null;
  return {
    mode: 'weekdays',
    days: Array.from({ length: 7 }, (_, day) => {
      const others = (kept?.[day] ?? []).filter((x) => x.sportId !== LIFT);
      const lift = lifting.get(day);
      return lift ? [lift, ...others].slice(0, 6) : others;
    }),
  };
}

/** The stored week as goal setup shows it. */
function weekDraftOf(week: Week | null, sports: Sports | null): WeekDraft {
  const known = (sports?.sports ?? []).map((s) => s.id).filter((id) => SPORTS.some((s) => s.id === id));
  if (!week || week.mode !== 'weekdays' || week.days.length !== 7) return { ...NO_WEEK, sports: known };
  const lifts = week.days.map((day) => day.find((x) => x.sportId === LIFT) ?? null);
  const count = lifts.filter(Boolean).length;
  if (count === 0) return { ...NO_WEEK, sports: known };
  const own = lifts.map((x) => (x ? x.title : null));
  const suggested: WeekDraft = { way: 'suggest', sports: [...new Set([LIFT, ...known])], liftDays: count, own };
  // A week Telic spread out is one again only if its days are still where Telic puts them.
  const spread = lifts.every((x) => !x?.fixed) && liftingDays(suggested).every((d) => lifts[d.day] !== null);
  return spread ? suggested : { ...suggested, way: 'own' };
}

function sportsToStore(week: WeekDraft, before: Sports | null): Sports | undefined {
  if (week.way !== 'suggest') return undefined;
  const had = before?.sports ?? [];
  const offered = new Set(SPORTS.map((s) => s.id));
  // A sport this screen does not offer was not unticked here, so it stays.
  const kept = had.filter((s) => !offered.has(s.id) || week.sports.includes(s.id));
  const added = SPORTS.filter((s) => week.sports.includes(s.id) && !had.some((h) => h.id === s.id)).map((s) => ({
    id: s.id,
    name: s.name,
    aim: null,
    fixedDays: [],
  }));
  return { sports: [...kept, ...added].slice(0, 12) };
}

export interface GoalSetup {
  /** `denied`: somebody under 18, who gets no targets. `view`: the goal in force. `done`: just set. */
  readonly phase: 'loading' | 'denied' | 'steps' | 'view' | 'done';
  readonly now: Date;
  readonly facts: Facts;
  /** The setup under way, or the goal in force while it is only looked at. */
  readonly draft: Draft;
  readonly step: Step;
  /** Where the step stands among those asked, from 1. */
  readonly position: number;
  readonly count: number;
  readonly changing: boolean;
  /** Continue ends the questions and shows the read-back. */
  readonly last: boolean;
  readonly canContinue: boolean;
  readonly train: TrainView;
  readonly outlook: Outlook;
  /** Where the goal in force was heading, while it is being changed. */
  readonly before: Outlook | null;
  /** The parts of the goal in force that can be changed by themselves. */
  readonly parts: readonly Part[];
  readonly pregnant: boolean;
  /** Whether this goal can be stored for this person. */
  readonly canSet: boolean;

  open: () => void;
  pickDirection: (d: Direction) => void;
  setPregnant: (on: boolean) => void;
  typeWeight: (weightKg: number | null) => void;
  ratherNot: () => void;
  move: (step: 'land' | 'room' | 'pace' | 'gap', by: -1 | 1) => void;
  setHolds: (on: boolean) => void;
  toggleWatch: (w: Watch) => void;
  showTrain: (view: TrainView) => void;
  toggleSport: (id: string) => void;
  setLiftDays: (n: number) => void;
  placeLift: (day: number, name: string | null) => void;
  setVoice: (v: Intensity) => void;
  useUsual: () => void;
  next: () => void;
  skip: () => void;
  /** False when there is nothing to go back to here, and the screen itself should close. */
  back: () => boolean;
  change: (part: Part) => void;
  /** Stores the goal. False when it could not be stored. */
  set: () => boolean;
  finish: () => void;
}

const select = {
  profile: (s: { log: LogState }) => s.log.profile,
  loose: (s: { log: LogState }) => s.log.loose,
};

/** Goal setup, the goal in force and changing it. The screen at /goal talks to nothing else. */
export function useGoalSetup(): GoalSetup {
  const profile = useLog(select.profile) as Profile;
  const loose = useLog(select.loose);
  const { putRecords, updateProfile, current } = useLogActions();
  const setup = useSetup();
  const { loaded, done, step, part, changing, train } = setup;

  // The minute does not matter here: a new day shows after the screen is opened again.
  const now = useMemo(() => new Date(), []);
  const records = useMemo(() => ({ loose }), [loose]);
  const goal = useMemo(() => goalInForce(records), [records]);
  const stored = useMemo(
    () => (goal ? draftOf(goal, weekDraftOf(usualWeek(records), sportList(records)), profile.intensity) : null),
    [goal, records, profile.intensity],
  );
  const draft = setup.draft ?? stored ?? newDraft(profile.intensity);
  const facts = useMemo(() => factsOf(profile, now, draft.weightKg), [profile, now, draft.weightKg]);

  useEffect(() => {
    if (useSetup.getState().loaded) return;
    void loadSetup().then((saved) => {
      if (useSetup.getState().loaded) return;
      put({ ...(restored(saved, current().profile.intensity) ?? IDLE), loaded: true });
    });
  }, [current]);

  const steps = useMemo(() => {
    const asked = part ? stepsToChange(part, draft, facts) : stepsOf(draft, facts);
    return part ? [...asked, 'readback' as const] : asked;
  }, [part, draft, facts]);

  const outlook = useMemo(() => outlookOf(draft, facts), [draft, facts]);
  const target = useMemo(() => targetInForce(records), [records]);
  const before = useMemo(
    () => (changing && stored ? outlookOf(stored, factsOf(profile, now)) : null),
    [changing, stored, profile, now],
  );

  const phase: GoalSetup['phase'] = !loaded
    ? 'loading'
    : facts.without === 'under_18'
      ? 'denied'
      : done
        ? 'done'
        : setup.draft === null && goal
          ? 'view'
          : 'steps';

  // On "Your goal" the food is the target in force, which a check-in may have moved since the goal was set.
  const shown = useMemo<Outlook>(
    () =>
      phase === 'view' && target && outlook.food
        ? { ...outlook, food: { kcal: target.kcal, proteinG: target.proteinG, carbsG: target.carbsG, fatG: target.fatG } }
        : outlook,
    [phase, target, outlook],
  );

  return useMemo(() => {
    const live = () => useSetup.getState();
    const factsFor = (d: Draft) => factsOf(current().profile, now, d.weightKg);
    /** Changes the draft under way. Does nothing while there is none. */
    const edit = (change: (d: Draft, f: Facts) => Draft) => {
      const d = live().draft;
      if (d) put({ draft: change(d, factsFor(d)) });
    };
    const pathOf = (d: Draft, f: Facts, p: Part | null): Step[] => (p ? [...stepsToChange(p, d, f), 'readback'] : stepsOf(d, f));
    const trainFor = (d: Draft): TrainView => (d.week.way === 'none' ? 'ways' : d.week.way);
    const go = (to: Step, d: Draft) => put({ step: to, train: to === 'train' ? trainFor(d) : live().train });

    const next = () => {
      const s = live();
      if (!s.draft) return;
      const f = factsFor(s.draft);
      if (s.step === 'train' && typeof s.train === 'number') return put({ train: 'own' });
      if (!answered(s.step, s.draft, f)) return;
      const d = fitted(s.draft, f);
      // Once the weight is answered, the usual settings need nothing else.
      if (s.usual && s.step === 'weigh') return put({ draft: d, step: 'readback', usual: false });
      const path = pathOf(d, f, s.part);
      const at = path.indexOf(s.step);
      const to = path[at + 1] ?? 'readback';
      put({ draft: d, part: to === 'readback' ? null : s.part });
      go(to, d);
    };

    return {
      phase,
      now,
      facts,
      draft,
      step,
      position: Math.max(0, steps.indexOf(step)) + 1,
      count: steps.length - 1,
      changing,
      last: steps[steps.indexOf(step) + 1] === 'readback' && part !== null,
      canContinue: typeof train === 'number' && step === 'train' ? true : answered(step, draft, facts),
      train,
      outlook: shown,
      before,
      parts: (['direction', 'target', 'pace', 'watch', 'week', 'coach'] as const).filter(
        (p) => stepsToChange(p, draft, facts).length > 0,
      ),
      pregnant: profile.noLossTargets,
      canSet: goalToStore(draft, facts, dayKey(now)) !== null,

      open: () => {
        const s = live();
        if (!s.loaded || s.done || s.draft) return;
        const log = current();
        // With a goal in force the screen shows it. A setup starts when a part of it is changed.
        if (!goalInForce(log))
          put({ ...IDLE, draft: { ...newDraft(log.profile.intensity), week: weekDraftOf(usualWeek(log), sportList(log)) } });
      },
      pickDirection: (d) => edit((dr, f) => (refused(f, d) ? dr : withDirection(dr, d, f))),
      setPregnant: (on) => {
        const log = current();
        const today = dayKey(now);
        updateProfile({ noLossTargets: on });
        if (on) {
          // A goal to lose weight ends here, and it does not come back when the switch is turned off again.
          const inForce = goalInForce(log);
          const loses = inForce && (inForce.direction === 'lose' || inForce.direction === 'recomp');
          putRecords(loses ? goalRecords(log, { goal: null, target: null }, today) : { target: undefined });
        }
        edit((dr) => {
          const f = factsFor(dr);
          return fitted(dr.direction && refused(f, dr.direction) ? withDirection(dr, null, f) : dr, f);
        });
      },
      typeWeight: (weightKg) =>
        edit((dr) => {
          const typed = { ...dr, weightKg, noWeight: false };
          return fitted(typed, factsFor(typed));
        }),
      ratherNot: () => {
        edit((dr) => {
          const none = { ...dr, weightKg: null, noWeight: true };
          return fitted(none, factsFor(none));
        });
        next();
      },
      move: (which, by) => edit((dr, f) => moved(which, dr, f, by)),
      setHolds: (holds) => edit((dr) => ({ ...dr, holds })),
      toggleWatch: (w) => edit((dr) => withWatch(dr, w)),
      showTrain: (view) => {
        if (view === 'suggest' || view === 'own') edit((dr) => ({ ...dr, week: { ...dr.week, way: view } }));
        put({ train: view });
      },
      toggleSport: (id) =>
        edit((dr) => {
          const on = dr.week.sports.includes(id);
          return { ...dr, week: { ...dr.week, sports: on ? dr.week.sports.filter((s) => s !== id) : [...dr.week.sports, id] } };
        }),
      setLiftDays: (n) =>
        edit((dr) => ({ ...dr, week: { ...dr.week, liftDays: Math.min(MOST_LIFT_DAYS, Math.max(0, Math.round(n))) } })),
      placeLift: (day, name) =>
        edit((dr) => {
          if (name !== null && !(LIFT_DAYS as readonly string[]).includes(name)) return dr;
          return { ...dr, week: { ...dr.week, way: 'own', own: dr.week.own.map((x, i) => (i === day ? name : x)) } };
        }),
      setVoice: (voice) => edit((dr) => ({ ...dr, voice })),
      useUsual: () => {
        const s = live();
        if (!s.draft?.direction) return;
        const f = factsFor(s.draft);
        if (refused(f, s.draft.direction)) return;
        // Without a weight there is one thing to ask first.
        if (f.without === 'weight' && !s.draft.noWeight) return put({ step: 'weigh', usual: true });
        put({ draft: fitted(s.draft, f), step: 'readback', usual: false, part: null });
      },
      next,
      skip: () => {
        const s = live();
        if (!s.draft || s.step !== 'train') return;
        put({ train: 'ways' });
        const path = pathOf(s.draft, factsFor(s.draft), s.part);
        go(path[path.indexOf('train') + 1] ?? 'readback', s.draft);
      },
      back: () => {
        const s = live();
        if (!s.draft) return false;
        if (s.step === 'train' && s.train !== 'ways') {
          put({ train: typeof s.train === 'number' ? 'own' : 'ways' });
          return true;
        }
        const f = factsFor(s.draft);
        // From the read-back, Back goes through every step again, the last one first.
        const path = pathOf(s.draft, f, s.part);
        const at = path.indexOf(s.step);
        if (at > 0) {
          go(path[at - 1]!, s.draft);
          return true;
        }
        if (s.part && !s.changing) {
          // One part of a goal that is not set yet: back to its read-back.
          put({ part: null, step: 'readback' });
          return true;
        }
        if (s.changing) {
          // Nothing of the goal in force was touched.
          put({ ...IDLE });
          return true;
        }
        if (s.draft.direction === null) put({ ...IDLE });
        return false;
      },
      change: (p) => {
        const s = live();
        const log = current();
        const inForce = goalInForce(log);
        const from =
          s.draft ?? (inForce ? draftOf(inForce, weekDraftOf(usualWeek(log), sportList(log)), log.profile.intensity) : null);
        if (!from) return;
        const f = factsFor(from);
        const d = fitted(from, f);
        const first = stepsToChange(p, d, f)[0];
        if (!first) return;
        put({ draft: d, part: p, changing: s.draft ? s.changing : true, usual: false });
        go(first, d);
      },
      set: () => {
        const s = live();
        if (!s.draft) return false;
        const log = current();
        const f = factsFor(s.draft);
        const today = dayKey(now);
        const toStore = goalToStore(s.draft, f, today);
        if (!toStore) return false;
        const earlier = goalInForce(log);
        const next: Goal = { ...toStore, id: newId(), watch: [...toStore.watch], better: earlier ? [...earlier.better] : [] };
        const food = outlookOf(s.draft, f).food;
        const { sex, restingKcal } = f.person;
        const records = {
          goal: next,
          // Rounded up, so the floor the record carries is never under the real one.
          target: food
            ? {
                from: today,
                ...food,
                adjustKcal: 0,
                basis: { sex, restingKcal: restingKcal === null ? null : Math.ceil(restingKcal) },
              }
            : null,
          week: weekToStore(s.draft.week, usualWeek(log)),
          sports: sportsToStore(s.draft.week, sportList(log)),
        };
        if (!fitsRecords(records)) return false;
        putRecords(goalRecords(log, records, today));
        updateProfile({
          ...profileOf(s.draft, toStore),
          ...(s.draft.weightKg !== null && log.profile.weightKg === null ? { weightKg: s.draft.weightKg } : {}),
        });
        put({ ...IDLE, done: true });
        return true;
      },
      finish: () => put({ ...IDLE, done: false }),
    };
  }, [
    phase,
    now,
    facts,
    draft,
    step,
    steps,
    part,
    changing,
    train,
    shown,
    before,
    profile.noLossTargets,
    current,
    putRecords,
    updateProfile,
  ]);
}

/** The goal in force, for the screens that only name it. */
export function useGoal(): Goal | null {
  const loose = useLog(select.loose);
  return useMemo(() => goalInForce({ loose }), [loose]);
}
