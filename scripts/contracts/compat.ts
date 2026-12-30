/**
 * Proves, at compile time, that everything the app saves today fits the new contracts, so an old log
 * or backup still loads. Goes away once src/domain takes its types from the contracts.
 */
import type { z } from 'zod';

import type { Exercise, LiftingSettings, Program, Routine } from '@/domain/lifting/types';
import type { CoachPrefs, FoodEntry, Profile, RecoveryCheck, WorkoutSession } from '@/domain/log';

import type * as C from '../../src/contracts';

type Fits<Old, Schema extends z.ZodType> = [Old] extends [z.input<Schema>] ? true : { does_not_fit: Old };
const yes = <T extends true>(): T => true as T;

yes<Fits<Profile, typeof C.Profile>>();
yes<Fits<CoachPrefs, typeof C.LearnedPrefs>>();
yes<Fits<FoodEntry, typeof C.FoodEntry>>();
yes<Fits<WorkoutSession, typeof C.WorkoutSession>>();
yes<Fits<RecoveryCheck, typeof C.RecoveryCheck>>();
yes<Fits<Routine, typeof C.Routine>>();
yes<Fits<Program, typeof C.Program>>();
yes<Fits<Exercise, typeof C.Exercise>>();
yes<Fits<LiftingSettings, typeof C.LiftingSettings>>();
