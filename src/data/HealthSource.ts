import type { HealthCharacteristics } from '@/domain/onboarding';
import type { RawHealthData, SourceId } from '@/domain/types';

export interface DateRange {
  readonly start: Date;
  readonly end: Date;
}

/**
 * Every data provider implements this. The app merges whatever is connected
 * (see merge.ts), so adding Google Health means writing one new class, not
 * touching scoring or UI.
 */
export interface HealthSource {
  readonly id: SourceId;
  readonly label: string;
  /** Can this source work on this device at all? */
  isAvailable(): Promise<boolean>;
  /** Ask for permission. Resolves true if the request completed (HealthKit never reveals read denials). */
  requestAccess(): Promise<boolean>;
  fetch(range: DateRange): Promise<RawHealthData>;
  /** Sex, birth year and height, where the source knows them (Apple Health does). */
  readCharacteristics?(): Promise<HealthCharacteristics>;
}
