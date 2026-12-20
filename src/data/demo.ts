import { addDays, dayKey, startOfDay } from '@/domain/dates';
import type { RawHealthData, Sample, SleepSegment, Workout } from '@/domain/types';

import type { DateRange, HealthSource } from './HealthSource';

/** Deterministic pseudo-random so the demo looks the same on every launch. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const at = (day: string, hours: number) => new Date(startOfDay(day).getTime() + hours * 3600_000);

/**
 * 60 days of plausible data with a rough patch (short sleep, a load spike)
 * in the final days, so every part of the UI has something to show.
 */
export function generateDemo(end: Date, days = 60): RawHealthData {
  const rand = rng(42);
  const last = dayKey(end);
  const hrv: Sample[] = [];
  const restingHr: Sample[] = [];
  const sleep: SleepSegment[] = [];
  const workouts: Workout[] = [];
  const steps: { day: string; value: number }[] = [];
  const src = 'Demo';

  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(last, -i);
    const rough = i <= 2; // last three days: bad stretch
    const sleepH = rough ? 5.6 + rand() * 0.8 : 6.9 + rand() * 1.4;
    const bed = 22.8 + rand() * 1.2; // hours after the previous midnight
    const prev = addDays(day, -1);
    let t = bed;
    const endT = bed + sleepH + 0.4;
    // Rough 90-minute cycles of core / deep / rem with a short wake.
    while (t < endT) {
      const stage = t - bed < 3 ? 'deep' : rand() < 0.4 ? 'rem' : 'core';
      const len = 0.5 + rand() * 0.8;
      sleep.push({ start: at(prev, t), end: at(prev, Math.min(t + len, endT)), stage, sourceName: src });
      t += len;
      if (rand() < 0.15) {
        sleep.push({ start: at(prev, t), end: at(prev, t + 0.1), stage: 'awake', sourceName: src });
        t += 0.1;
      }
    }

    const hrvBase = 52 + Math.sin(i / 9) * 1.5;
    for (const h of [1, 3, 5])
      hrv.push({
        at: at(day, h),
        value: rough ? hrvBase * (0.7 + rand() * 0.1) : hrvBase * (0.9 + rand() * 0.2),
        sourceName: src,
      });
    restingHr.push({ at: at(day, 12), value: rough ? 59 + rand() * 3 : 53 + rand() * 3, sourceName: src });
    steps.push({ day, value: Math.round(i === 1 ? 3900 : 6500 + rand() * 6000) });

    const trains = rough || (i % 7 !== 0 && rand() < 0.6);
    if (trains) {
      const mins = rough ? 85 : 35 + rand() * 40;
      const start = at(day, 18);
      workouts.push({
        start,
        end: new Date(start.getTime() + mins * 60_000),
        activity: rand() < 0.5 ? 'Running' : 'Traditional strength training',
        durationMin: mins,
        energyKcal: Math.round(mins * 9),
        sourceName: src,
      });
    }
  }
  return { hrv, restingHr, sleep, steps, workouts };
}

export class DemoSource implements HealthSource {
  readonly id = 'demo' as const;
  readonly label = 'Demo data';
  async isAvailable() {
    return true;
  }
  async readCharacteristics() {
    return { sex: 'male' as const, birthYear: 2003, heightCm: 178 };
  }

  async requestAccess() {
    return true;
  }
  async fetch({ end }: DateRange): Promise<RawHealthData> {
    return generateDemo(end);
  }
}
