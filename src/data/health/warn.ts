/**
 * The only way this folder writes a log line. It takes no error and no value: what HealthKit says in an error is not ours to
 * vouch for, and nothing read from Health may reach a log.
 */
export type HealthStep =
  | 'asking for access'
  | 'reading HRV'
  | 'reading resting heart rate'
  | 'reading sleep'
  | 'reading steps'
  | 'reading workouts'
  | 'reading weight'
  | 'reading food'
  | 'saving what was logged';

export const warnHealth = (step: HealthStep) => console.warn(`Apple Health: ${step} failed`);
