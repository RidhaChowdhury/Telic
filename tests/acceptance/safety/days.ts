import { addDays, startOfDay } from '@/domain/dates';
import type { DayKey, DayMetrics } from '@/domain/types';

interface Day {
  readonly hrv: number;
  readonly restingHr: number;
  readonly asleepMin: number;
  readonly workoutMin: number;
}

const after = (day: DayKey, minutes: number) => new Date(startOfDay(day).getTime() + minutes * 60_000);

/** Invented days up to and including `today`, oldest first. `back` is how many days ago one was. */
export const daysOf = (today: DayKey, count: number, of: (back: number) => Day): DayMetrics[] =>
  Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const day = addDays(today, -back);
    const { hrv, restingHr, asleepMin, workoutMin } = of(back);
    return {
      day,
      hrv,
      restingHr,
      restingHrCarried: false,
      sleep: {
        day,
        asleepMin,
        inBedMin: asleepMin + 30,
        start: after(day, 420 - asleepMin),
        end: after(day, 420),
        deepMin: 70,
        remMin: 90,
        awakeMin: 20,
        sourceName: 'Invented watch',
      },
      steps: 8000,
      workouts: workoutMin
        ? [
            {
              start: after(day, 1020),
              end: after(day, 1020 + workoutMin),
              activity: 'Running',
              durationMin: workoutMin,
              energyKcal: null,
              sourceName: 'Invented watch',
            },
          ]
        : [],
      workoutMin,
    };
  });
