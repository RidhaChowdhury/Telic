import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { shiftRest, stopRest } from '@/domain/lifting';
import { activityFor } from '@/domain/lifting/activity';
import { endWorkoutActivity, liveActivitiesEnabled, onActivityAction, showWorkoutActivity } from '@/native/liveActivity';
import {
  alertsAllowed,
  askForAlerts,
  cancelRestAlert,
  playRestSound,
  scheduleRestAlert,
  vibrateRestOver,
} from '@/native/restAlerts';

import { useLog } from './LogContext';
import { getTimerNoticeState, setTimerNoticeState } from './useTimerNotice';
import { useLifting } from './useLifting';

export { useTimerNotice } from './useTimerNotice';

/** A rest that ended more than this long ago is not announced: the app was away and the alert already told the user. */
const LATE_MS = 2000;

const IOS = Platform.OS === 'ios';

const setNotice = (patch: Partial<ReturnType<typeof getTimerNoticeState>>) =>
  setTimerNoticeState({ ...getTimerNoticeState(), ...patch });

async function refreshAlertsNotice() {
  if (IOS) setNotice({ alertsOff: (await alertsAllowed()) === 'off' });
}

/**
 * Everything a workout does outside its own screens: the alert when a rest
 * ends, the vibration and sound, and the Lock Screen and Dynamic Island.
 * Mounted once at the root, it watches the open session, so screens only ever
 * change the session and never call these services themselves.
 */
export function WorkoutEffects() {
  const ready = useLog((s) => s.ready);
  const lifting = useLifting();
  const { session, settings, unit } = lifting;

  // Callbacks that outlive a render (timers, Lock Screen taps) read the newest values from here.
  const latest = useRef(lifting);
  useEffect(() => {
    latest.current = lifting;
  });

  // The Lock Screen and Dynamic Island follow the session. No session, or the setting off: clear them,
  // which also removes one left over from a killed app.
  const activityKey = ready && session && settings.lockScreen ? JSON.stringify(activityFor(session, unit)) : null;
  useEffect(() => {
    if (!ready) return;
    if (!activityKey) {
      void endWorkoutActivity();
      setNotice({ countdownOff: false });
      return;
    }
    void showWorkoutActivity(JSON.parse(activityKey)).then(() => setNotice({ countdownOff: IOS && !liveActivitiesEnabled() }));
  }, [ready, activityKey]);

  // The alert waits for the exact end of the rest. It moves with -15 and +15 and goes when the rest does.
  // Its words follow the next set, which can change during the rest.
  const restEnd = session?.rest?.endsAt ?? null;
  const next = session?.rest ? activityFor(session, unit) : null;
  const words = next ? [next.exercise, next.setLabel, next.target].filter(Boolean).join(' · ') : '';
  useEffect(() => {
    if (!ready) return;
    if (!restEnd) {
      void cancelRestAlert();
      return;
    }
    let stale = false;
    void (async () => {
      let status = await alertsAllowed();
      if (stale) return;
      if (status === 'ask') {
        // The first rest is the first time the user can tell why Telic wants this.
        status = (await askForAlerts()) ? 'on' : 'off';
        void refreshAlertsNotice();
        if (stale) return;
      }
      if (status !== 'on') return;
      await scheduleRestAlert({
        endsAt: Date.parse(restEnd),
        title: 'Rest over',
        body: words,
        sound: settings.sound,
        timeSensitive: settings.focusAlerts,
      });
    })();
    return () => {
      stale = true;
    };
  }, [ready, restEnd, words, settings.sound, settings.focusAlerts]);

  // At zero with the app open: vibrate, chime, and clear the rest. Away from the app the Lock Screen keeps saying
  // "Rest over"; back after the end, the rest is cleared in silence. Only this clears a rest that ran out.
  useEffect(() => {
    if (!restEnd) return;
    const end = Date.parse(restEnd);
    const over = () => {
      if (AppState.currentState !== 'active' || Date.now() < end) return;
      if (Date.now() - end <= LATE_MS) {
        void vibrateRestOver();
        if (latest.current.settings.sound) void playRestSound();
      }
      latest.current.update(stopRest);
    };
    // Timers may fire a moment early, so aim just past the end.
    const id = setTimeout(over, Math.max(0, end - Date.now()) + 20);
    const sub = AppState.addEventListener('change', over);
    return () => {
      clearTimeout(id);
      sub.remove();
    };
  }, [restEnd]);

  // -15, +15 and Skip on the Lock Screen.
  useEffect(
    () =>
      onActivityAction((action) => {
        const now = Date.now();
        latest.current.update((s) => (action === 'skip' ? stopRest(s) : shiftRest(s, action === 'plus15' ? 15 : -15, now)));
      }),
    [],
  );

  // Notice for the workout screen: look again when the app returns, since the user may have just changed iPhone Settings.
  useEffect(() => {
    void refreshAlertsNotice();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshAlertsNotice();
    });
    return () => sub.remove();
  }, []);

  return null;
}
