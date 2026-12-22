/**
 * Source-agnostic health data model. Every data source (Apple Health now,
 * Google Health later) maps its own records into these shapes, so scoring and
 * coaching never know where a number came from.
 */

export type SourceId = 'apple-health' | 'google-health' | 'demo';

/** Local calendar day, `YYYY-MM-DD`. */
export type DayKey = string;

/** A point reading: HRV (ms; SDNN from Apple Health, RMSSD from Google Health) or resting heart rate (bpm). */
export interface Sample {
  readonly at: Date;
  readonly value: number;
  /** Device or app that recorded it, e.g. "Apple Watch", "Google Health". */
  readonly sourceName: string;
}

export type SleepStage = 'inBed' | 'asleep' | 'awake' | 'core' | 'deep' | 'rem';

export interface SleepSegment {
  readonly start: Date;
  readonly end: Date;
  readonly stage: SleepStage;
  readonly sourceName: string;
}

export interface DailyTotal {
  readonly day: DayKey;
  readonly value: number;
}

export interface Workout {
  /** Apple Health's id, when the source has one. */
  readonly id?: string;
  readonly start: Date;
  readonly end: Date;
  readonly activity: string;
  readonly durationMin: number;
  readonly energyKcal: number | null;
  /** Running and walking workouts only. */
  readonly distanceKm?: number | null;
  readonly sourceName: string;
}

export interface RawHealthData {
  readonly hrv: readonly Sample[];
  readonly restingHr: readonly Sample[];
  readonly sleep: readonly SleepSegment[];
  /** Already de-duplicated across devices by the source (HealthKit statistics do this). */
  readonly steps: readonly DailyTotal[];
  readonly workouts: readonly Workout[];
  /** Body weight readings, kg (smart scales, manual entries). Optional: older sources omit it. */
  readonly bodyMassKg?: readonly Sample[];
  /** Calories and protein logged by other apps (MyFitnessPal, MacroFactor) into Apple Health. */
  readonly dietaryKcal?: readonly DailyTotal[];
  readonly dietaryProteinG?: readonly DailyTotal[];
}

export const EMPTY_RAW: RawHealthData = { hrv: [], restingHr: [], sleep: [], steps: [], workouts: [] };

export interface Night {
  /** The day you woke up on. */
  readonly day: DayKey;
  readonly asleepMin: number;
  readonly inBedMin: number;
  readonly start: Date;
  readonly end: Date;
  readonly deepMin: number;
  readonly remMin: number;
  readonly awakeMin: number;
  readonly sourceName: string;
}

export interface DayMetrics {
  readonly day: DayKey;
  /** Overnight HRV in ms: SDNN or RMSSD, the same measure on every day (see merge.ts). */
  readonly hrv: number | null;
  readonly restingHr: number | null;
  /** True when today's RHR was missing and yesterday's value was used. */
  readonly restingHrCarried: boolean;
  readonly sleep: Night | null;
  readonly steps: number | null;
  readonly workouts: readonly Workout[];
  readonly workoutMin: number;
}

export type ComponentKey = 'hrv' | 'restingHr' | 'sleep';

export interface ComponentResult {
  readonly key: ComponentKey;
  /** Today's value in display units (ms, bpm, minutes asleep). */
  readonly value: number | null;
  /** Personal baseline in the same units, or the sleep target for sleep. */
  readonly baseline: number | null;
  /** Today vs baseline, signed, e.g. -0.18 = 18% below. */
  readonly deltaPct: number | null;
  /** 0-100 contribution before weighting. Null when unavailable. */
  readonly points: number | null;
  /** Final weight used (after re-normalising around missing parts). 0 if unused. */
  readonly weight: number;
  readonly state: 'ok' | 'missing' | 'calibrating';
}

export type Band = 'push' | 'maintain' | 'recover';

export interface RecoveryResult {
  readonly day: DayKey;
  readonly score: number | null;
  readonly band: Band | null;
  /**
   * full: all three inputs present with baselines.
   * partial: score computed from a subset (e.g. no HRV from a Fitbit).
   * calibrating: fewer than MIN_BASELINE_DAYS of history for HRV and RHR.
   * none: nothing to score.
   */
  readonly confidence: 'full' | 'partial' | 'calibrating' | 'none';
  readonly components: Readonly<Record<ComponentKey, ComponentResult>>;
}

export interface Settings {
  /** Nightly sleep target in minutes. */
  readonly sleepNeedMin: number;
  readonly useDemoData: boolean;
  /** Set once the person allows Apple Health in onboarding; no Health read happens before. */
  readonly healthConnected: boolean;
  /** ISO time onboarding finished. Null shows onboarding. */
  readonly onboardedAt: string | null;
}

export const DEFAULT_SETTINGS: Settings = { sleepNeedMin: 8 * 60, useDemoData: false, healthConnected: false, onboardedAt: null };
