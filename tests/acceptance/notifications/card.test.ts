import { showsNotifyCard } from '@/domain/notifications';

/**
 * The card on Today that offers the morning call. That it stands there, and what its buttons do, is in
 * .maestro/accept/notify.yml and notify-later.yml. This is the rule behind it, from `@/domain/notifications`:
 *
 *   showsNotifyCard({ sessions, allowed, answered })  ->  true or false
 *     sessions  what was started, in the shape of the log: `endedAt` is null while it runs
 *     allowed   what alertsAllowed() in src/native/restAlerts.ts says. 'ask': iOS never asked. 'off': the person said no
 *     answered  whether the person ever tapped Turn on notifications or Not now, on this phone
 */
type Input = Parameters<typeof showsNotifyCard>[0];

const FINISHED = { endedAt: '2026-12-16T18:40:00.000Z' };
const RUNNING = { endedAt: null };
const card = (over: Partial<Input> = {}) => showsNotifyCard({ sessions: [FINISHED], allowed: 'ask', answered: false, ...over });

describe('the card that offers the morning call', () => {
  it('[NOTIF-002] is there after the first finished session, when iOS was never asked', () => {
    expect(card()).toBe(true);
  });

  it('[NOTIF-002] is still there later, when nobody answered it', () => {
    expect(card({ sessions: [FINISHED, FINISHED, RUNNING] })).toBe(true);
  });

  it('[NOTIF-002] is not there on a first day with nothing done', () => {
    expect(card({ sessions: [] })).toBe(false);
  });

  it('[NOTIF-002] is not there while the first session runs', () => {
    expect(card({ sessions: [RUNNING] })).toBe(false);
  });

  it('[NOTIF-002] is never there again after an answer, however many sessions follow', () => {
    // Not now does not reach iOS, so iOS still says that it was never asked.
    expect(card({ answered: true, sessions: [FINISHED, FINISHED, FINISHED] })).toBe(false);
  });

  it('[NOTIF-002] is not there when notifications are on already', () => {
    expect(card({ allowed: 'on' })).toBe(false);
  });

  it('[NOTIF-002] is not there when they were refused, or switched off later in iOS Settings', () => {
    expect(card({ allowed: 'off' })).toBe(false);
  });
});
