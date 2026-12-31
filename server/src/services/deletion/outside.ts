import type { Env } from '../../router';

/** Secrets, set by the owner in Cloudflare. A server without them runs, and refuses what needs them (docs/ENV_SETUP.md). */
export interface Keys {
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  /** The text of the .p8 file. */
  APPLE_PRIVATE_KEY?: string;
  REVENUECAT_SECRET_KEY?: string;
  /** Proves that a message is from RevenueCat. */
  REVENUECAT_WEBHOOK_SECRET?: string;
}
export type EnvWithKeys = Env & Keys;

/** The app gives up after 10 seconds (docs/API_SPEC.md, section 1), and ending a sign-in takes three calls in a row. */
const WAIT_MS = 3000;

export type Service = 'Apple' | 'RevenueCat';

/** No good answer from outside. The person can try again. The name goes to the log, so it never holds what was sent. */
export class Unanswered extends Error {
  constructor(service: Service, status?: number) {
    super(`${service} did not answer well`);
    this.name = `${service} answered ${status ?? 'nothing'}`;
  }
}

/** A key of ours is missing or wrong, which only the owner can repair. The name goes to the log here too. */
export class NotSetUp extends Error {
  constructor(what: string) {
    super(`Not set up on this server: ${what}`);
    this.name = `Not set up: ${what}`;
  }
}

/** A `signal` in `init` can end it sooner. */
export async function ask(service: Service, url: string, init: RequestInit = {}): Promise<Response> {
  try {
    const late = AbortSignal.timeout(WAIT_MS);
    return await fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, late]) : late });
  } catch {
    // What fetch throws can hold the address, and that can hold a person's id.
    throw new Unanswered(service);
  }
}
