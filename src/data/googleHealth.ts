import { EMPTY_RAW, type RawHealthData } from '@/domain/types';

import type { DateRange, HealthSource } from './HealthSource';

/**
 * Google Health API source. NOT IMPLEMENTED: placeholder so the rest of the
 * app is already shaped for a second source. See docs/google-health.md.
 *
 * Why it exists: Google Health's iOS app writes resting HR, sleep, steps and
 * workouts from a Fitbit into Apple Health, but not HRV. Reading Google
 * Health directly is the only way to get Fitbit HRV into the score.
 *
 * Implementation outline:
 *  1. Google OAuth 2.0 in-app (expo-auth-session), tokens in expo-secure-store.
 *  2. Call the Google Health API (REST) for HRV, resting HR, sleep, steps and
 *     exercise over `range`; map into RawHealthData.
 *  3. Google Health API scopes are "Restricted": fine for personal use as a
 *     test user on your own Cloud project; a public release needs Google's
 *     verification and security assessment.
 */
export class GoogleHealthSource implements HealthSource {
  readonly id = 'google-health' as const;
  readonly label = 'Google Health';

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async requestAccess(): Promise<boolean> {
    return false;
  }

  async fetch(_range: DateRange): Promise<RawHealthData> {
    return EMPTY_RAW;
  }
}
