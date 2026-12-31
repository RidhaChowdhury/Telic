import { EMPTY_RAW, type RawHealthData } from '@/domain/types';

import type { HealthSource } from '../HealthSource';

/** For the web: there is no Apple Health. Metro takes appleHealth.ios.ts on an iPhone. */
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
