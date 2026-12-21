/**
 * Everything a workout does outside its own screens: the alert when a rest
 * ends, the vibration and sound, and the Lock Screen and Dynamic Island.
 * Mounted once at the root, it watches the open session, so screens only ever
 * change the session and never call these services themselves.
 */
export function WorkoutEffects() {
  return null;
}
