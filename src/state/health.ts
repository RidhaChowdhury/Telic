import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { z } from 'zod';

import type { BodyMeasure } from '@/contracts/entities/recovery';
import { loadWaiting, saveWaiting } from '@/data/health/waiting';
import { isInHealth, putInHealth } from '@/data/health/write';
import type { LogState } from '@/data/logModel';
import { alsoWaiting, AMOUNTS, changed, inHealth, type InHealth, type Logged, type Waiting } from '@/domain/health/writes';
import { sameContent, type WorkoutSession } from '@/domain/log';
import { isWorkoutInHealth, removeWorkoutFromHealth, saveWorkoutToHealth } from '@/native/healthWorkout';

import { useLog, useLogActions } from './LogContext';

/** The weigh-ins of a log. A weigh-in has no list of its own there, so it is among the loose records. */
const weighed = new WeakMap<object, Logged['weights']>();
function weightsIn(loose: LogState['loose']): Logged['weights'] {
  let weights = weighed.get(loose);
  if (!weights) {
    const measures = Object.entries(loose).filter(([id]) => id.startsWith('measure:'));
    weights = measures.map(([, body]) => body as z.infer<typeof BodyMeasure>);
    weighed.set(loose, weights);
  }
  return weights;
}
const logged = ({ food, water, sessions, loose }: LogState): Logged => ({ food, water, sessions, weights: weightsIn(loose) });

/**
 * A log with no trace of any record: not read yet, or everything was deleted at once. Neither says that somebody took
 * something out, and what is in Apple Health stays there when Telic's own data goes.
 */
const isBlank = (log: LogState) => log.cursor === null && Object.keys(log.marks).length === 0;

/**
 * Keeps what Telic wrote to Apple Health the same as the log. What still has to be done is kept on the phone, so closing the
 * app, a locked phone or an error only delays it.
 */
export function healthWrites(log: { readonly current: () => LogState; readonly putSession: (s: WorkoutSession) => void }) {
  let last: LogState | null = null;
  let waiting: Waiting = {};
  /** Changed since it was last looked at, so what is being written for it may be old already. */
  const touched = new Set<string>();
  /** The log was found empty, so what was kept is about things that are gone. */
  let forget = false;
  const loaded = loadWaiting().then((kept) => {
    if (!forget) waiting = alsoWaiting(kept, waiting);
  });
  // Not kept because the phone is full: it is still done now, and only a restart would forget it.
  const keep = () => loaded.then(() => saveWaiting(waiting)).catch(() => undefined);
  /** Once the old copy is out, the new one has to follow, also after a restart. */
  const mustFollow = (id: string) => {
    waiting = { ...waiting, [id]: 'new' };
    return keep();
  };

  async function settleEntry(id: string, how: Waiting[string], logNow: () => InHealth | null): Promise<boolean> {
    const may = AMOUNTS[id.split(':')[0] as keyof typeof AMOUNTS];
    if (how === 'change') {
      const there = await isInHealth(id, may).catch(() => null);
      if (there === null) return false;
      if (!there) return true;
      await mustFollow(id);
    }
    const now = logNow();
    return putInHealth(id, may, now && 'amounts' in now ? now : null);
  }

  async function settleWorkout(id: string, how: Waiting[string], logNow: () => InHealth | null): Promise<boolean> {
    const key = id.slice('session:'.length);
    const find = () => log.current().sessions.find((s) => s.id === key);
    const session = find();
    const now = session ? logNow() : null;
    if (!session || !now || !('start' in now)) return removeWorkoutFromHealth(key);
    // The summary saves a lift itself, with its energy, and says so there. One a Watch recorded is not Telic's to change.
    if (session.health ? session.health.status !== 'saved' : session.kind === 'lift') return true;
    if (how === 'change') {
      const there = await isWorkoutInHealth(key);
      if (there === null) return false;
      if (!there) return true;
      await mustFollow(id);
    }
    const { sportId, distanceKm } = now;
    const [start, end] = [new Date(now.start), new Date(now.end)];
    const health = await saveWorkoutToHealth({ id: key, start, end, kcal: session.health?.kcal ?? null, sportId, distanceKm });
    if (health.status === 'failed') return false;
    if (health.status === 'declined') return !session.health;
    const latest = find();
    if (latest && !sameContent(latest.health, health)) log.putSession({ ...latest, health });
    return true;
  }

  async function settle(id: string): Promise<void> {
    const how = waiting[id];
    if (!how) return;
    touched.delete(id);
    // Only looked up when it is needed: what the person turned off can leave many of these waiting.
    const now = () => inHealth(logged(log.current()), id);
    const done = await (id.startsWith('session:') ? settleWorkout : settleEntry)(id, how, now);
    if (!done || touched.has(id)) return;
    const { [id]: _, ...rest } = waiting;
    waiting = rest;
    await keep();
  }

  let running: Promise<void> | null = null;
  let again = false;
  /** Does what waits, one after the other. Asked for while it runs, it looks once more at the end. */
  function run(): Promise<void> {
    again = true;
    running ??= (async () => {
      await loaded;
      while (again) {
        again = false;
        for (const id of Object.keys(waiting)) {
          if (last === null || isBlank(log.current())) break;
          await settle(id);
        }
      }
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    run,
    /** Tells it the log as it is now. The first time that is only where it starts from. */
    async seen(next: LogState): Promise<void> {
      const before = last;
      last = next;
      if (isBlank(next)) {
        forget = true;
        waiting = {};
        return keep();
      }
      if (before) {
        const more = changed(logged(before), logged(next), (id) => next.marks[id]?.dirty === true);
        if (Object.keys(more).length === 0) return;
        for (const id of Object.keys(more)) touched.add(id);
        waiting = alsoWaiting(waiting, more);
        await keep();
      }
      return run();
    },
  };
}

/** Mounted once, beside the log. It draws nothing. */
export function HealthWrites(): null {
  const ready = useLog((s) => s.ready);
  const log = useLog((s) => s.log);
  const { current, putSession } = useLogActions();
  const [writes] = useState(() => healthWrites({ current, putSession }));
  useEffect(() => {
    if (ready) void writes.seen(log);
  }, [ready, log, writes]);
  // What could not be written, such as while the phone was locked, is tried again when the person comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void writes.run();
    });
    return () => sub.remove();
  }, [writes]);
  return null;
}
