import { EMPTY_RAW, type RawHealthData } from '@/domain/types';

import type { HealthSource } from './HealthSource';

/**
 * Non-iOS stand-in (web preview, future Android). Metro picks
 * appleHealth.ios.ts on iOS; this file keeps the import path valid elsewhere.
 */
export class AppleHealthSource implements HealthSource {
  readonly id = 'apple-health' as const;
  readonly label = 'Apple Health';
  async isAvailable(): Promise<boolean> {
    return false;
  }
  async requestAccess(): Promise<boolean> {
    return false;
  }
  async fetch(): Promise<RawHealthData> {
    return EMPTY_RAW;
  }
}
