/**
 * The alert, vibration and sound when a rest ends. This file is the version
 * for web and tests, where there is nothing to do; restAlerts.ios.ts is the
 * real one. Nothing here ever throws.
 */
export type AlertsAllowed = 'on' | 'off' | 'ask';

export interface RestAlert {
  /** When the rest ends, epoch ms. */
  readonly endsAt: number;
  readonly title: string;
  readonly body: string;
  /** Play the chime with the alert. */
  readonly sound: boolean;
  /** Break through a Focus. */
  readonly timeSensitive: boolean;
}

/** 'ask' means iOS has not asked the user yet; 'off' means they said no. */
export async function alertsAllowed(): Promise<AlertsAllowed> {
  return 'off';
}

/** Shows the iOS permission prompt once. True when alerts are allowed afterwards. */
export async function askForAlerts(): Promise<boolean> {
  return false;
}

/** One alert at a time: this replaces the one already waiting. */
export async function scheduleRestAlert(_alert: RestAlert): Promise<void> {}

export async function cancelRestAlert(): Promise<void> {}

/** The vibration at zero, with the app open. */
export async function vibrateRestOver(): Promise<void> {}

/** The chime at zero, with the app open. It plays alongside the user's music. */
export async function playRestSound(): Promise<void> {}
