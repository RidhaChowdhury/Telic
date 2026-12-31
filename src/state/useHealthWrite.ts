import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import type { WorkoutSession } from '@/domain/log';
import { saveWorkoutToHealth } from '@/native/healthWorkout';

import { useLogActions } from './LogContext';

/**
 * Saves a just-finished session to Apple Health once. The result is stored on
 * the session, so it is never written again; `saveWorkoutToHealth` also looks
 * for a workout carrying this session id first, in case the app was killed
 * after the write and before the store.
 */
export function useHealthWrite(session: WorkoutSession, fresh: boolean, kcal: number | null) {
  const { putSession } = useLogActions();
  const latest = useRef(session);
  useEffect(() => {
    latest.current = session;
  }, [session]);
  const [retrying, setRetrying] = useState(false);

  const save = useCallback(async () => {
    const { id, startedAt, endedAt } = latest.current;
    if (!endedAt) return;
    const health = await saveWorkoutToHealth({ id, start: new Date(startedAt), end: new Date(endedAt), kcal });
    putSession({ ...latest.current, health });
  }, [kcal, putSession]);

  const writes = fresh && Platform.OS === 'ios';
  const waiting = writes && !session.health;
  useEffect(() => {
    if (waiting) void save();
  }, [waiting, save]);

  const retry = useCallback(async () => {
    setRetrying(true);
    await save();
    setRetrying(false);
  }, [save]);

  return { saving: waiting || retrying, retry };
}
