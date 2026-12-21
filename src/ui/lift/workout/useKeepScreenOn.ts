import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

/** Keeps the screen on while the workout is open. Failing (web without wake lock) is fine, so errors are dropped. */
export function useKeepScreenOn() {
  useEffect(() => {
    activateKeepAwakeAsync('workout').catch(() => {});
    return () => {
      deactivateKeepAwake('workout').catch(() => {});
    };
  }, []);
}
