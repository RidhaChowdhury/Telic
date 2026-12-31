import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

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
const files = () =>
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/__tests__|\.test\.|^generated\//.test(file));
const textOf = (file: string) => readFileSync(join(SRC, file), 'utf8');
const atALock = () => files().filter((file) => AT_A_LOCK.test(textOf(file)));

/** What a file takes from src/state/entitlement.ts, however it is written. A gate can be made of any of it. */
function takesOfThePlan(file: string, text: string): string[] {
  const isIt = (from: string) =>
    (from.startsWith('@/') ? from.slice(2) : posix.join(posix.dirname(file), from)).replace(/\.tsx?$/, '') ===
    'state/entitlement';
  const named = [...text.matchAll(/\b(?:import|export)\b([^;'"`]*)\bfrom\s*['"]([^'"]+)['"]/g)]
    .filter(([, , from]) => isIt(from!))
    .flatMap(([, names]) => /\{([^}]*)\}/.exec(names!)?.[1]?.split(',') ?? ['all of it'])
    .map((name) => name.trim())
    .filter((name) => name !== '');
  const loaded = [...text.matchAll(/\b(?:import|require)\s*\(\s*['"`]([^'"`]+)['"`]/g)].filter(([, from]) => isIt(from!));
  // The preview of a plan that was in the log before there was one to buy.
  return [...named, ...loaded.map(() => 'all of it'), ...(/\blog\.entitlement\b/.test(text) ? ['log.entitlement'] : [])];
}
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
  /^state\/foodPhoto\.ts$/,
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

  it('[PAY-006] are the only ones that know about the plan, so nothing else can be shut without a plan', () => {
    expect(existsSync(join(SRC, 'state/entitlement.ts'))).toBe(true);
    // The app asks for the plan when it opens and when it comes to the front, and Today has to know if a check-in is due.
    const fine = (file: string, name: string) => name === 'checkPlan' || file === 'state/useToday.ts';
    const knows = files().filter((file) => takesOfThePlan(file, textOf(file)).some((name) => !fine(file, name)));
    expect(knows.filter((file) => !MAY.some((place) => place.test(file)))).toEqual([]);
  });

  it('[PAY-006] would be found when somebody shuts another part: this search knows how it can be written', () => {
    const gates = [
      `import { entitlementStore } from '@/state/entitlement';`,
      `import {\n  checkPlan,\n  entitlementStore as plan,\n} from '../../state/entitlement';`,
      `import * as plan from '@/state/entitlement';`,
      `export * from '@/state/entitlement';`,
      `const plan = await import('@/state/entitlement');`,
      `const pro = useLog((s) => s.log.entitlement === 'pro');`,
    ];
    for (const gate of gates)
      expect([gate, takesOfThePlan('app/lift/index.tsx', gate).some((name) => name !== 'checkPlan')]).toEqual([gate, true]);
    expect(takesOfThePlan('app/_layout.tsx', `import { checkPlan } from '@/state/entitlement';`)).toEqual(['checkPlan']);
    expect(takesOfThePlan('app/lift/index.tsx', `import { useLog } from '@/state/LogContext';`)).toEqual([]);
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
