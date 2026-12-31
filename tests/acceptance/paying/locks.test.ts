import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { closeServers, somebody, subscriber, type Scene } from './phone';
import { clockAt } from './server';

/**
 * PAY-006 and the second half of PAY-011: what is locked, and which places can bring up the sheet. What is free is in
 * docs/DECISIONS.md: X1 (logging food, workouts and recovery, and the recovery card), X3 (safety), and COACH-003 (Something
 * hurts, Sick and I'm back). What is paid is X2 and section 8 of docs/USER_FLOWS.md.
 */
let scene: Scene;
afterEach(closeServers);

describe('every lock in the app', () => {
  it('[PAY-006] is on the coach, food photos and the check-in, and on nothing else', async () => {
    scene = await somebody({ tries: 'none left' });
    expect([...scene.phone.telic.PAID_PARTS].sort()).toEqual([
      'check_in',
      'coach.message',
      'coach.short_on_time',
      'coach.travelling',
      'food.photo',
    ]);
  });

  it('[PAY-006] is shut for somebody who never paid and has no free try left', async () => {
    scene = await somebody({ tries: 'none left' });
    expect(scene.phone.locked).toEqual(scene.phone.telic.PAID_PARTS);
  });

  it('[PAY-006] is open for somebody who pays', async () => {
    scene = await subscriber('yearly');
    expect(scene.phone.locked).toEqual([]);
  });

  it('[PAY-006] leaves a message and a photo open while a free try is left', async () => {
    scene = await somebody({ tries: 'all left' });
    const { telic } = scene.phone;
    expect([telic.isLocked('coach.message'), telic.isLocked('food.photo')]).toEqual([false, false]);
  });

  it('[PAY-006] counts messages and photos apart: no photo left does not lock a message', async () => {
    scene = await somebody({ tries: 'all left' });
    const { phone, server } = scene;
    await server.answered(phone.person, 'photo');
    await server.answered(phone.person, 'photo');
    await phone.telic.checkPlan();
    expect([phone.telic.isLocked('coach.message'), phone.telic.isLocked('food.photo')]).toEqual([false, true]);
  });
});

const SRC = join(__dirname, '../../../src');
/** Every file of the app that asks whether something is locked, or that leads to the sheet. */
const AT_A_LOCK = /\bisLocked\s*\(|\bopenSubscribe\s*\(|['"`]\/subscribe\b/;
const atALock = () =>
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/__tests__|\.test\.|^generated\//.test(file))
    .filter((file) => AT_A_LOCK.test(readFileSync(join(SRC, file), 'utf8')));
/** The sheet itself, and the four places that may lead to it: the coach, a food photo, the check-in, and Your plan in Settings. */
const MAY = [
  /^app\/subscribe\.tsx$/,
  /^ui\/subscribe\//,
  /^state\/entitlement\.ts$/,
  /^app\/(\(tabs\)\/)?coach\.tsx$/,
  /^ui\/coach\//,
  /^state\/coach\.ts$/,
  /^app\/food\/photo\.tsx$/,
  /^ui\/food\/photo\//,
  /^app\/check-in\.tsx$/,
  /^ui\/checkin\//,
  /^state\/checkin\.ts$/,
  /^app\/settings\//,
  /^ui\/settings\//,
];

describe('the places that lead to the sheet', () => {
  it('[PAY-011] are the coach, a food photo, the check-in and Your plan: no notification, workout, session or safety message', () => {
    expect(existsSync(join(SRC, 'app/subscribe.tsx'))).toBe(true);
    expect(atALock().filter((file) => !MAY.some((place) => place.test(file)))).toEqual([]);
  });

  it('[PAY-006] none of them is where somebody logs, recovers, is hurt or sick, asks for help, exports or deletes', () => {
    expect(existsSync(join(SRC, 'app/subscribe.tsx'))).toBe(true);
    const free = /hurt|sick|back|pause|help|safety|export|delete|recovery|workout|water|weight|barcode|scan|search|goal/i;
    expect(atALock().filter((file) => free.test(file))).toEqual([]);
  });
});

describe('the sheet does not open by itself', () => {
  it('[PAY-011] not when the app opens, also with a message that waits', async () => {
    scene = await somebody({ tries: 'none left' });
    const { phone } = scene;
    await phone.telic.openSubscribe('coach', { kind: 'message', text: 'Can I run tomorrow?' });
    await phone.open();
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-011] not when the last free try is used', async () => {
    scene = await somebody({ tries: 'all left' });
    const { phone, server } = scene;
    await server.useEveryTry(phone.person);
    await phone.telic.checkPlan();
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-011] not when a plan ends, and not on Your plan', async () => {
    scene = await subscriber('monthly');
    const { phone, server } = scene;
    clockAt('2027-01-30T18:05:00.000Z');
    const ended = { product: 'pro_monthly', until: '2027-01-30T18:00:00.000Z', cancelledAt: '2027-01-10T09:00:00.000Z' } as const;
    await server.changes(phone.person, 'EXPIRATION', ended);
    await phone.telic.checkPlan();
    await phone.telic.openYourPlan();
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-011] not when a purchase that waited is approved', async () => {
    scene = await somebody({ tries: 'none left' });
    const { phone, store } = scene;
    store.next = 'it waits for approval';
    await phone.telic.openSubscribe('settings');
    await phone.telic.buy();
    phone.telic.closeSubscribe();
    await store.approves();
    await phone.telic.checkPlan();
    expect(phone.locked).toEqual([]);
    expect(phone.sheetIsOpen).toBe(false);
  });
});
