import { SETTINGS, type SettingKey } from '@/contracts/settings';

import { addDays, startOfDay } from '../dates';
import { todayKey } from './clock';
import { HURTING_ASK_DAYS } from './limits';
import type { DayKind, TodayInput } from './types';

/** What is true of this day, before anything is chosen for it. */

const settingOf = (day: TodayInput, key: SettingKey) => day.settings[key] ?? SETTINGS[key].default;
export const isOn = (day: TodayInput, key: SettingKey): boolean => settingOf(day, key) === true;
export const pinnedScreen = (day: TodayInput): string => String(settingOf(day, 'today.first'));

/** `until` is the last day it counts. */
const going = (day: TodayInput, kind: TodayInput['situations'][number]['kind'], since = todayKey(day.now)): boolean => {
  const key = todayKey(day.now);
  return day.situations.some((s) => s.kind === kind && s.from <= since && (s.until === null || s.until >= key));
};

/** Sick, until the person says otherwise. */
export const isPaused = (day: TodayInput): boolean => going(day, 'sick');

/** Something hurts, from the day it was said until the last day it counts. */
export const isHurting = (day: TodayInput): boolean => going(day, 'hurting');

/** Something was taken out of the plan a week ago or longer, and nobody has asked since. */
export const askIfHurting = (day: TodayInput): boolean => going(day, 'hurting', addDays(todayKey(day.now), -HURTING_ASK_DAYS));

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const weekday = (day: TodayInput): string => WEEKDAYS[startOfDay(todayKey(day.now)).getDay()]!;

/** The day of the check-in, not opened yet. Without Telic Pro there is one, ever. */
export const checkInDue = (day: TodayInput): boolean =>
  weekday(day).toLowerCase() === settingOf(day, 'today.checkin') &&
  (day.pro ? !day.checkIns.includes(todayKey(day.now)) : day.checkIns.length === 0);

/** From the plan, done or not. Kept with each open, because habits of rest days are other ones. */
export const dayKindOf = (day: Pick<TodayInput, 'now' | 'planned'>): DayKind =>
  day.planned.some((p) => p.day === todayKey(day.now)) ? 'training' : 'rest';
