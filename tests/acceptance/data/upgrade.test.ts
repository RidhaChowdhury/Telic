import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { IsoTime, RecordId } from '@/contracts/common';
import { checkBody, isKind, RECORDS, type RecordKind } from '@/contracts/records';
import type { Change } from '@/contracts/sync';
import { waterOn } from '@/state/logStore';

import { BACKUP, newPhone, Phone, setClock, settle, setsOf } from './app';
import { emptyD1, type TestD1 } from './d1';
import { stopTheClock } from './server';

/**
 * QUAL-008: a phone with the last build's database gets this build. phone-v1.sql says what is in it and what had not
 * been sent yet. The update is installed at 08:00 on December 16.
 */
const LAST_BUILD = readFileSync(join(__dirname, 'phone-v1.sql'), 'utf8');
const POUND = 0.45359237;

interface OldSet {
  readonly weightKg: number | null;
}
interface OldWorkout {
  readonly id: string;
  readonly exercises: readonly { readonly name: string; readonly sets: readonly OldSet[] }[];
}

/** What the last build kept, read from its own tables. */
function keptBy(phone: Phone) {
  const bodies = (table: string, order: string) =>
    phone.database
      .rows<{ body: string }>(`SELECT body FROM ${table} ORDER BY ${order}`)
      .map((r) => JSON.parse(r.body) as { id: string });
  const value = (key: string) => {
    const row = phone.database.rows<{ value: string }>('SELECT value FROM kv WHERE key = ?', key)[0];
    return row && (JSON.parse(row.value) as { v: unknown }).v;
  };
  const list = (key: string) => (value(key) ?? []) as readonly { readonly id: string }[];
  return {
    food: bodies('food_entries', 'id'),
    workouts: bodies('workout_sessions', 'id') as unknown as OldWorkout[],
    checks: bodies('recovery_checks', 'day'),
    water: list('water'),
    routines: list('routines'),
    programs: list('programs'),
    customExercises: list('customExercises'),
    profile: value('profile'),
    prefs: value('prefs'),
    lifting: value('lifting'),
    consents: value('consents'),
  };
}

/** A phone with the last build on it. `edit` changes its database first. */
function phoneWithLastBuild(db: TestD1, edit = '') {
  const phone = new Phone(db);
  phone.database.file.exec(LAST_BUILD + edit);
  return { phone, kept: keptBy(phone) };
}

const hasRecords = (phone: Phone) =>
  phone.database.rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'records'").length > 0;

async function open(phone: Phone) {
  await phone.open();
  if (!hasRecords(phone)) throw new Error('The update did not run: this database has no table "records"');
  return phone;
}

async function updated(edit = '') {
  const { phone, kept } = phoneWithLastBuild(db, edit);
  await open(phone);
  return { phone, kept };
}

const bodies = (phone: Phone, kind: string) => phone.records(kind).map((r) => r.body);
const byId = <T extends { readonly id: string }>(list: readonly T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));

let db: TestD1;
beforeEach(() => {
  stopTheClock();
  setClock('2026-12-16T08:00:00.000Z');
  db = emptyD1();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('what the person had logged', () => {
  it('[QUAL-008] every food is still there, late at night and in other alphabets too', async () => {
    const { phone, kept } = await updated();
    expect(kept.food).toHaveLength(3);
    expect(byId(phone.log.food)).toEqual(kept.food);
    expect(bodies(phone, 'food')).toEqual(kept.food);
  });

  it('[QUAL-008] every drink is still there', async () => {
    const { phone, kept } = await updated();
    expect(byId(phone.log.water)).toEqual(kept.water);
    expect(bodies(phone, 'water')).toEqual(kept.water);
    expect(waterOn(phone.log, '2026-12-14')).toBeCloseTo(723.176, 6);
  });

  it('[QUAL-008] water that an older build counted on the recovery check becomes one drink on that day', async () => {
    const { phone } = await updated(`
      DELETE FROM kv WHERE key = 'water';
      UPDATE recovery_checks SET body = json_set(body, '$.waterMl', 750) WHERE day = '2026-12-14';`);
    expect(waterOn(phone.log, '2026-12-14')).toBe(750);
    expect(waterOn(phone.log, '2026-12-15')).toBe(0);
    expect(bodies(phone, 'water')).toEqual([expect.objectContaining({ day: '2026-12-14', ml: 750 })]);
  });

  it('[QUAL-008] every recovery check is still there', async () => {
    const { phone, kept } = await updated();
    expect([...phone.log.checks].sort((a, b) => (a.day < b.day ? -1 : 1))).toEqual(kept.checks);
    expect(bodies(phone, 'check')).toEqual(kept.checks);
  });

  it('[QUAL-008] every workout is still there, with every lift, set, run and note as it was', async () => {
    const { phone, kept } = await updated();
    expect(kept.workouts).toHaveLength(5);
    // An id the app gives a set or a lift may come on top. Nothing may be missing.
    expect(byId(phone.log.sessions)).toMatchObject(kept.workouts);
  });

  it('[QUAL-008] a workout that was running goes on, with its rest and the set that was next', async () => {
    const { phone } = await updated();
    const running = phone.log.sessions.find((s) => s.endedAt === null)!;
    expect(running).toMatchObject({ id: 's-open', rest: { endsAt: '2026-12-15T22:12:30.000Z' } });
    const [sled] = running.exercises;
    const sets = sled!.sets.map((s, i) => (i === 1 ? { ...s, reps: 9, done: true } : s));
    await phone.does({ type: 'session/put', session: { ...running, exercises: [{ ...sled!, sets }] } });
    await phone.open();
    expect(setsOf(phone.log, 's-open')).toEqual([
      {
        name: 'Sled drag, 20 m',
        sets: [
          [90 * POUND, 8, true],
          [90 * POUND, 9, true],
        ],
      },
    ]);
  });

  it.each([
    ['routines', 'routine'],
    ['programs', 'program'],
    ['customExercises', 'exercise'],
  ] as const)('[QUAL-008] %s are still there', async (list, kind) => {
    const { phone, kept } = await updated();
    expect(byId(phone.log[list] as readonly { id: string }[])).toEqual(byId(kept[list]));
    expect(bodies(phone, kind)).toEqual(byId(kept[list]));
  });

  it.each(['profile', 'prefs', 'lifting'] as const)('[QUAL-008] %s is as the person left it', async (kind) => {
    const { phone, kept } = await updated();
    expect(phone.log[kind]).toEqual(kept[kind]);
    expect(bodies(phone, kind)).toEqual([kept[kind]]);
  });

  it('[QUAL-008] each yes and each no is still there, with its date and wording', async () => {
    const { phone, kept } = await updated();
    expect(phone.log.consents).toEqual(kept.consents);
    const table = phone.database.rows('SELECT kind, granted, at, wording FROM consents ORDER BY kind');
    expect(table.map((r) => [r.kind, r.granted, r.at, r.wording])).toEqual([
      ['body', 1, '2026-12-15T12:30:00.000Z', '2026-12-01'],
      ['food', 1, '2026-12-15T12:30:00.000Z', '2026-12-01'],
      ['recovery', 0, '2026-12-15T21:00:00.000Z', '2026-12-01'],
      ['training', 1, '2026-12-15T12:30:00.000Z', '2026-12-01'],
    ]);
  });

  it('[QUAL-008] the time of the last backup is still known', async () => {
    const { phone } = await updated();
    expect(phone.log.lastSyncAt).toBe('2026-12-15T12:30:30.000Z');
  });

  it('[QUAL-008] two years of workouts lose no set', async () => {
    // Every second day for two years: 365 workouts of 5 lifts with 4 sets.
    const { phone } = await updated(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 365),
        day(i, d) AS (SELECT i, date('2026-12-13', '-' || (2 * i) || ' days') FROM n)
      INSERT INTO workout_sessions SELECT 'old-' || i, d, d || 'T17:00:00.000Z', d || 'T18:00:00.000Z', json_object(
        'id', 'old-' || i, 'kind', 'lift', 'title', 'Workout ' || i, 'day', d, 'startedAt', d || 'T17:00:00.000Z', 'endedAt', d || 'T18:00:00.000Z',
        'run', NULL, 'mobility', NULL, 'notes', '', 'exercises', (
          SELECT json_group_array(json_object('name', 'Lift ' || l.value, 'sets', (
            SELECT json_group_array(json_object('weightKg', 20 + s.value, 'reps', 5 + l.value, 'done', json('true'))) FROM json_each('[0,1,2,3]') s
          ))) FROM json_each('[0,1,2,3,4]') l
        )) FROM day;`);
    const old = phone.log.sessions.filter((s) => s.id.startsWith('old-'));
    expect(old).toHaveLength(365);
    expect(
      new Set(old.map((s) => JSON.stringify(s.exercises.map((e) => e.sets.map((x) => [x.weightKg, x.reps, x.done]))))),
    ).toEqual(new Set([JSON.stringify([5, 6, 7, 8, 9].map((reps) => [20, 21, 22, 23].map((kg) => [kg, reps, true])))]));
    expect(phone.records('set').filter((r) => r.parent?.startsWith('old-'))).toHaveLength(365 * 5 * 4);
  });
});

describe('how it is kept now', () => {
  it('[QUAL-008] each set is a record of its own, in the order of its lift, and says which workout it is from', async () => {
    const { phone, kept } = await updated();
    for (const workout of kept.workouts) {
      const heads = (phone.records('session').find((r) => r.id === workout.id)?.body as { exercises: { key: string }[] })
        .exercises;
      const sets = phone.records('set').filter((r) => r.parent === workout.id);
      const asKept = heads.map(({ key }) =>
        sets
          .map((r) => r.body as { sessionId: string; exerciseKey: string; order: number })
          .filter((s) => s.sessionId === workout.id && s.exerciseKey === key)
          .sort((a, b) => a.order - b.order),
      );
      expect(asKept).toMatchObject(workout.exercises.map((e) => e.sets.map((s, order) => ({ ...s, order }))));
      expect(sets).toHaveLength(workout.exercises.flatMap((e) => e.sets).length);
    }
  });

  it('[QUAL-008] the same lift done twice in one workout keeps its two groups of sets apart', async () => {
    const { phone } = await updated();
    expect(setsOf(phone.log, 's-import')).toEqual([
      {
        name: 'Cable curl',
        sets: [
          [35 * POUND, 12, true],
          [35 * POUND, 11, true],
        ],
      },
      { name: 'Tricep Pushdown (V bar)', sets: [[42.5 * POUND, 10, true]] },
      { name: 'Cable curl', sets: [[27.5 * POUND, 15, true]] },
    ]);
    expect(new Set(phone.records('set').map((r) => r.id)).size).toBe(phone.records('set').length);
  });

  it('[QUAL-008] every record has the shape the contract asks for, so the server can take it', async () => {
    const { phone } = await updated();
    const wrong = phone.records().flatMap((r) => {
      if (!isKind(r.kind)) return [`${r.kind}: not a kind`];
      const kind: RecordKind = RECORDS[r.kind];
      const body = r.body as Record<string, unknown>;
      const checked = checkBody(r.kind, body);
      const copied = (['day', 'at', 'parent'] as const).filter((c) => kind[c] !== undefined && r[c] !== body[kind[c]]);
      return [
        ...(checked.ok ? [] : [`${r.kind}:${r.id}: ${checked.field}`]),
        ...copied.map((c) => `${r.kind}:${r.id}: column ${c}`),
        ...(RecordId.safeParse(r.id).success ? [] : [`${r.kind}: id "${r.id}"`]),
        ...(IsoTime.safeParse(r.edited_at).success ? [] : [`${r.kind}:${r.id}: edited_at "${r.edited_at}"`]),
      ];
    });
    expect(wrong).toEqual([]);
  });

  it('[QUAL-008] the old tables stay under their new names, so the move can be undone', async () => {
    const { phone, kept } = await updated();
    const count = (table: string) => phone.database.rows(`SELECT count(*) AS n FROM ${table}`)[0]?.n;
    expect(count('v1_food_entries')).toBe(kept.food.length);
    expect(count('v1_workout_sessions')).toBe(kept.workouts.length);
    expect(count('v1_recovery_checks')).toBe(kept.checks.length);
  });

  it('[QUAL-008] a phone that updated and one with a new install have the same tables', async () => {
    const tables = (p: Phone) =>
      p.database.rows("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name");
    const { phone } = await updated();
    expect(tables(phone)).toEqual(tables(await newPhone(db)));
  });
});

describe('after the update', () => {
  it('[QUAL-008] opening the app again changes nothing', async () => {
    const { phone } = await updated();
    const before = phone.database.dump();
    const log = phone.log;
    await phone.open();
    expect(phone.log).toEqual(log);
    expect(phone.database.dump()).toEqual(before);
  });

  it('[QUAL-008] what is removed or changed stays so when the app opens again', async () => {
    const { phone } = await updated();
    await phone.does(
      { type: 'water/remove', id: 'd-1' },
      { type: 'food/remove', id: 'f-bar' },
      { type: 'session/remove', id: 's-import' },
      { type: 'profile', patch: { heightCm: 171 } },
    );
    await phone.open();
    expect(waterOn(phone.log, '2026-12-14')).toBe(250);
    expect(byId(phone.log.food).map((f) => f.id)).toEqual(['f-late', 'f-oats']);
    expect(byId(phone.log.sessions).map((s) => s.id)).toEqual(['s-legs', 's-open', 's-run', 's-stretch']);
    expect(phone.log.profile).toMatchObject({ heightCm: 171, goal: 'lose' });
  });

  it('[QUAL-008] with no space left on the phone nothing is changed, and it works once there is space', async () => {
    const { phone, kept } = phoneWithLastBuild(db);
    const before = phone.database.dump();
    phone.database.full(true);
    await phone.open().catch(() => undefined);
    expect(phone.database.dump()).toEqual(before);

    phone.database.full(false);
    await open(phone);
    expect(byId(phone.log.sessions)).toMatchObject(kept.workouts);
    expect(byId(phone.log.food)).toEqual(kept.food);
    expect(byId(phone.log.water)).toEqual(kept.water);
  });
});

/** An updated phone, and the server as its last build left it at 12:30 on December 15: workouts whole, with their sets inside. */
async function withOldBackup() {
  const { phone, kept } = await updated();
  setClock('2026-12-15T12:30:30.000Z');
  await phone.signIn('000000.test');
  await phone.network.ask('PUT', '/v1/consents', {
    consents: BACKUP.map((kind) => ({ kind, granted: true, at: '2026-12-15T12:30:00.000Z', wording: '2026-12-01' })),
  });
  // The second set of the squat was corrected from 135 to 140 lb after this.
  const before = kept.workouts
    .filter((w) => w.id !== 's-open')
    .map((w) =>
      w.id === 's-legs'
        ? {
            ...w,
            exercises: w.exercises.map((e, i) =>
              i === 0 ? { ...e, sets: e.sets.map((s, n) => (n === 1 ? { ...s, weightKg: 135 * POUND } : s)) } : e,
            ),
          }
        : w,
    );
  const change = (kind: string) => (body: { id?: string; day?: string }) => ({
    id: `${kind}:${body.id ?? body.day}`,
    deleted: false,
    body,
  });
  const one = (kind: 'profile' | 'prefs' | 'lifting') => ({ id: kind, deleted: false, body: kept[kind] });
  const mistake = { ...kept.food[0]!, id: 'f-gone', day: '2026-12-14', at: '2026-12-14T19:00:00.000Z' };
  await phone.network.ask('POST', '/v1/entries', {
    changes: [
      ...before.map(change('session')),
      ...[...kept.food, mistake].map(change('food')),
      ...kept.checks.map(change('check')),
      ...kept.water.map(change('water')),
      ...kept.routines.map(change('routine')),
      ...kept.programs.map(change('program')),
      ...kept.customExercises.map(change('exercise')),
      ...(['profile', 'prefs', 'lifting'] as const).map(one),
    ] satisfies Change[],
  });
  setClock('2026-12-16T08:00:00.000Z');
  return { phone, kept };
}

/** Ids of everything the server holds for this phone's person. */
async function heldFor(phone: Phone) {
  const { entries } = (await phone.network.ask('GET', '/v1/entries')) as { entries: { id: string }[] };
  return entries.map((e) => e.id).sort();
}

/** The person's next phone, where nothing was ever logged. */
async function nextPhone() {
  const phone = await newPhone(db);
  await phone.signIn('000000.test');
  await phone.answer(true, ['training', 'food', 'body']);
  return phone;
}

describe('the backup after the update', () => {
  it('[QUAL-008] a phone that never agreed still sends nothing', async () => {
    const { phone } = await updated("DELETE FROM kv WHERE key IN ('consents', 'consentOutbox', 'lastSyncAt');");
    await phone.sync();
    expect(phone.network.calls).toEqual([]);
    expect(phone.waiting()).toContain('food:f-oats');
  });

  it('[QUAL-008] a yes given before still counts: everything it covers reaches the server, each set by itself', async () => {
    const { phone } = await withOldBackup();
    await settle(phone);
    const held = await heldFor(phone);
    const covered = phone.records().filter((r) => r.kind !== 'check');
    expect(held).toEqual(covered.map((r) => (r.kind === r.id ? r.kind : `${r.kind}:${r.id}`)).sort());
    expect(held.filter((id) => id.startsWith('set:'))).toHaveLength(14);

    const before = phone.network.sent().length;
    await phone.sync();
    expect(phone.network.sent()).toHaveLength(before);
  });

  it('[QUAL-008] a no the server had not heard yet is told, and what it covers leaves the server but not the phone', async () => {
    const { phone } = await withOldBackup();
    expect(await heldFor(phone)).toEqual(expect.arrayContaining(['check:2026-12-14', 'check:2026-12-15']));
    await phone.sync();
    expect((await heldFor(phone)).filter((id) => id.startsWith('check:'))).toEqual([]);
    expect(phone.log.checks).toHaveLength(2);
  });

  it('[QUAL-008] a food that was removed before the update does not come back from the backup', async () => {
    const { phone } = await withOldBackup();
    await settle(phone);
    expect(byId(phone.log.food).map((f) => f.id)).toEqual(['f-bar', 'f-late', 'f-oats']);
    const other = await nextPhone();
    await other.sync();
    expect(byId(other.log.food).map((f) => f.id)).toEqual(['f-bar', 'f-late', 'f-oats']);
  });

  it('[QUAL-008] a set corrected before the update is not put back by the older copy in the backup', async () => {
    const { phone } = await withOldBackup();
    await settle(phone);
    expect(setsOf(phone.log, 's-legs')?.[0]?.sets[1]).toEqual([140 * POUND, 5, true]);
  });

  it('[QUAL-008] workouts backed up whole by the last build have every set once, on this phone and on a new one', async () => {
    const { phone, kept } = await withOldBackup();
    await settle(phone);
    expect(byId(phone.log.sessions)).toMatchObject(kept.workouts);
    const other = await nextPhone();
    await settle(other, phone);
    expect(byId(other.log.sessions)).toMatchObject(kept.workouts);
    expect(byId(phone.log.sessions)).toMatchObject(kept.workouts);
    expect(other.records('set')).toHaveLength(14);
    expect(phone.records('set')).toHaveLength(14);
  });
});
