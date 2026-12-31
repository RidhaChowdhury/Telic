import { startOfDay } from '../dates';
import type { DayKey } from '../types';

/**
 * The instant a food is saved with: a day and a time ("08:05") on the phone's own clock. Food cannot be logged ahead,
 * so anything later than now is now. The entry then belongs to today, whatever day was picked.
 */
export function loggedAt(day: DayKey, clock: string, now: Date): string {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  const at = startOfDay(day);
  // The clock's own hour, not hours since midnight: the two differ on the days the clocks change.
  at.setHours(hours, minutes);
  return (at > now ? now : at).toISOString();
}
