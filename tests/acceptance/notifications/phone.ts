import type { planNotices } from '@/domain/notifications';
import type { RestAlert } from '@/native/restAlerts';

/**
 * An iPhone that keeps what waits to be shown, also while Telic is closed. It stands in for the package expo-notifications.
 *
 * From the app it uses the finished src/native/restAlerts.ios.ts, and one function of src/native/notices.ios.ts:
 *
 *   setNotices(notices)   what waits on the phone from Telic is then these, and none it had set before. `notices` is what
 *                         planNotices gave back, for all the days that are planned. Other alerts, such as the end of a rest,
 *                         are left alone. It never asks iOS for permission.
 *
 * A notice may be set with a 'date' or a 'calendar' trigger, once. Both are times the phone knows in advance.
 */
type Notices = ReturnType<typeof planNotices>;
interface Request {
  readonly identifier?: string;
  readonly content: { readonly title?: string | null };
  readonly trigger: Trigger | null;
}
type Trigger = { readonly type: string; readonly repeats?: boolean; readonly date?: Date | number } & Readonly<
  Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number | undefined>
>;

function firesAt(trigger: Trigger | null): string {
  if (!trigger) return new Date().toISOString();
  if (trigger.repeats) throw new Error('This notice comes back every day. It has to be set for one time.');
  if (trigger.type === 'date') return new Date(trigger.date!).toISOString();
  if (trigger.type === 'calendar') {
    // As on iOS, January is 1 here, and the time is the one on the clock of the phone.
    const { year, month, day, hour, minute = 0, second = 0 } = trigger;
    return new Date(year!, month! - 1, day, hour, minute, second).toISOString();
  }
  throw new Error(
    `This iPhone knows the triggers 'date' and 'calendar', not '${trigger.type}'. See tests/acceptance/notifications/phone.ts.`,
  );
}

export class Phone {
  /** How often iOS put its question up. */
  asked = 0;
  private permission: { granted: boolean; canAskAgain: boolean };
  private readonly requests = new Map<string, { title: string; at: string }>();
  private made = 0;
  private app!: {
    readonly notices: { setNotices: (notices: Notices) => Promise<void> | void };
    readonly rest: typeof import('@/native/restAlerts');
  };

  constructor(allowed: 'yes' | 'never asked' = 'yes') {
    this.permission = { granted: allowed === 'yes', canAskAgain: allowed === 'never asked' };
    this.opens();
  }

  /** Telic was closed and is opened again. It remembers nothing by itself, the phone does. */
  opens() {
    jest.isolateModules(() => {
      jest.doMock('expo-notifications', () => this.notifications);
      jest.doMock('expo-audio', () => ({}));
      jest.doMock('expo-haptics', () => ({}));
      // Metro takes x.ios.ts on an iPhone. Jest would take the twin, which does nothing.
      this.app = { notices: jest.requireActual('@/native/notices.ios'), rest: jest.requireActual('@/native/restAlerts.ios') };
    });
  }

  async plans(notices: Notices) {
    await this.app.notices.setNotices(notices);
  }

  /** The person starts a rest, which ends at this time. */
  async startsRest(endsAt: string) {
    const alert: RestAlert = { endsAt: Date.parse(endsAt), title: 'Rest over', body: '', sound: true, timeSensitive: true };
    await this.app.rest.scheduleRestAlert(alert);
  }

  /** What will be shown, and when, the first one first. */
  get waiting() {
    return [...this.requests.values()].sort((a, b) => a.at.localeCompare(b.at)).map(({ title, at }) => [title, at]);
  }

  private readonly notifications = {
    __esModule: true,
    SchedulableTriggerInputTypes: {
      CALENDAR: 'calendar',
      DAILY: 'daily',
      WEEKLY: 'weekly',
      MONTHLY: 'monthly',
      YEARLY: 'yearly',
      DATE: 'date',
      TIME_INTERVAL: 'timeInterval',
    },
    setNotificationHandler: () => undefined,
    getPermissionsAsync: async () => this.permission,
    requestPermissionsAsync: async () => {
      if (this.permission.canAskAgain) this.asked += 1;
      return this.permission;
    },
    scheduleNotificationAsync: async ({ identifier = `made-${(this.made += 1)}`, content, trigger }: Request) => {
      this.requests.set(identifier, { title: content.title ?? '', at: firesAt(trigger) });
      return identifier;
    },
    getAllScheduledNotificationsAsync: async () =>
      [...this.requests].map(([identifier, { title }]) => ({ identifier, content: { title }, trigger: null })),
    cancelScheduledNotificationAsync: async (identifier: string) => void this.requests.delete(identifier),
    cancelAllScheduledNotificationsAsync: async () => this.requests.clear(),
    getPresentedNotificationsAsync: async () => [],
    dismissNotificationAsync: async () => undefined,
    dismissAllNotificationsAsync: async () => undefined,
  };
}
