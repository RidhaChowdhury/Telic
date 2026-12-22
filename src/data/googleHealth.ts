import { dayKey } from '@/domain/dates';
import { EMPTY_RAW, type RawHealthData, type Sample } from '@/domain/types';

import { accessToken, dropAccessToken, googleConnection, SignInExpired } from './googleAuth';
import type { DateRange, HealthSource } from './HealthSource';
import { timedFetch } from './timedFetch';

/**
 * Google Health API: overnight HRV from a Fitbit. Google Health's iPhone app
 * already copies resting heart rate, sleep, steps and workouts into Apple
 * Health, so Telic reads those there and asks Google only for what is missing.
 * See docs/google-health.md.
 */
const BASE = 'https://health.googleapis.com/v4/users/me';
const NAME = 'Google Health';
/** Fitbits and Pixel Watches only: no HRV that other apps or phones wrote into Google Health. */
const WEARABLES = 'users/me/dataSourceFamilies/google-wearables';
/** Local hour given to a nightly value, so it counts as that morning's reading. */
const MORNING_HOUR = 6;
/** Far more pages than 60 nights need. Stops a paging fault from looping. */
const MAX_PAGES = 10;

export interface HrvPage {
  readonly dataPoints?: readonly {
    readonly dataSource?: { readonly platform?: string };
    readonly dailyHeartRateVariability?: {
      readonly date?: { readonly year?: number; readonly month?: number; readonly day?: number };
      readonly averageHeartRateVariabilityMilliseconds?: number;
    };
  }[];
  readonly nextPageToken?: string;
}

/**
 * One sample per night. The request asks for wearables only; this also leaves
 * out anything a phone copied in, since from Apple Health that is SDNN, a
 * different measure.
 */
export function hrvSamples(page: HrvPage): Sample[] {
  return (page.dataPoints ?? []).flatMap((p) => {
    if (p.dataSource?.platform === 'HEALTH_KIT' || p.dataSource?.platform === 'HEALTH_CONNECT') return [];
    const { date, averageHeartRateVariabilityMilliseconds: value } = p.dailyHeartRateVariability ?? {};
    if (!date?.year || !date.month || !date.day || !value || !(value > 0)) return [];
    return [{ at: new Date(date.year, date.month - 1, date.day, MORNING_HOUR), value, sourceName: NAME }];
  });
}

export class AccountNotLinked extends Error {
  constructor() {
    super('This Google account has no Google Health data. Connect the account your Fitbit uses.');
  }
}

let problem: string | null = null;
/** Why the last load got no HRV, for Settings. Null when it worked. */
export const googleProblem = () => problem;

async function get<T>(path: string): Promise<T> {
  const ask = async () => timedFetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  let res = await ask();
  if (res.status === 401) {
    dropAccessToken();
    res = await ask();
  }
  if (res.ok) return JSON.parse(res.text) as T;
  if (res.text.includes('ACCOUNT_NOT_LINKED')) throw new AccountNotLinked();
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Google refused the request (${res.status}). Disconnect, then connect again.`);
  }
  throw new Error(`Google Health did not answer (${res.status}). Telic tries again on the next load.`);
}

export async function fetchHrv(start: Date): Promise<Sample[]> {
  const filter = `daily_heart_rate_variability.date >= "${dayKey(start)}"`;
  const samples: Sample[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const query = new URLSearchParams({ filter, dataSourceFamily: WEARABLES, ...(pageToken ? { pageToken } : {}) });
    const page = await get<HrvPage>(`/dataTypes/daily-heart-rate-variability/dataPoints?${query}`);
    samples.push(...hrvSamples(page));
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  return samples;
}

/** Google asks for this once after signing in. It fails when the account has no Google Health profile. */
export const checkAccount = () => get<unknown>('/identity');

export class GoogleHealthSource implements HealthSource {
  readonly id = 'google-health' as const;
  readonly label = NAME;

  /** True once connected. An ended sign-in still counts as not available: Settings offers to reconnect. */
  async isAvailable(): Promise<boolean> {
    return (await googleConnection().catch(() => 'off')) === 'on';
  }

  /** Signing in happens in Settings, never while data loads. */
  async requestAccess(): Promise<boolean> {
    return true;
  }

  /** Offline, or Google down, costs the HRV and not the rest of the load. */
  async fetch({ start }: DateRange): Promise<RawHealthData> {
    try {
      const hrv = await fetchHrv(start);
      problem = null;
      return { ...EMPTY_RAW, hrv };
    } catch (error) {
      // An ended sign-in has its own state in Settings.
      problem = error instanceof SignInExpired ? null : error instanceof Error ? error.message : 'Google Health did not answer.';
      console.warn('Google Health: HRV failed', error);
      return EMPTY_RAW;
    }
  }
}
