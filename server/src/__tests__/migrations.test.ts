import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Me } from '../../../src/contracts/api/payloads';
import { isKind, RECORDS } from '../../../src/contracts/records';
import { newD1, type TestD1 } from '../../../tests/acceptance/data/d1';

import { appleKeys, food, phoneWith, workout } from './phones';

const DIR = join(__dirname, '../../migrations');
const sql = (file: string) => readFileSync(join(DIR, file), 'utf8');
const LAST = '0006_records.sql';

const tokenOf = (id: string) => id.padEnd(64, '0');
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const EARLY = '2026-12-20T10:00:00.000Z';
const LATE = '2026-12-21T10:00:00.000Z';

/** What the first server wrote, in its own words, so these tests hold after its code is gone. */
const register = (db: TestD1, id: string) =>
  db.rows('INSERT INTO devices (id, token_hash, created_at) VALUES (?, ?, ?)', id, hashOf(tokenOf(id)), EARLY);
const link = (db: TestD1, id: string, sub: string, name: string | null) => {
  db.rows(
    `INSERT INTO accounts (id, apple_sub, name, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (apple_sub) DO UPDATE SET name = COALESCE(excluded.name, accounts.name)`,
    `account-of-${id}`,
    sub,
    name,
    EARLY,
  );
  db.rows('UPDATE devices SET account_id = (SELECT id FROM accounts WHERE apple_sub = ?) WHERE id = ?', sub, id);
};
const store = (db: TestD1, device: string, id: string, body: unknown, at: string) =>
  db.rows(
    `INSERT INTO entries (device_id, id, kind, body, deleted, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (device_id, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, updated_at = excluded.updated_at`,
    device,
    id,
    id.split(':')[0],
    body === null ? null : JSON.stringify(body),
    body === null ? 1 : 0,
    at,
  );

let db: TestD1;
let migrate: (last?: string) => void;
const phone = (id: string) => phoneWith(db, tokenOf(id));
const entries = () => db.rows('SELECT * FROM entries ORDER BY device_id, id');
const realFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = appleKeys as unknown as typeof fetch;
  ({ db, migrate } = newD1());
  migrate('0001');
  for (const id of ['alone', 'first', 'second', 'idle']) register(db, id);
  store(db, 'alone', 'profile', { goal: 'gain' }, EARLY);
  store(db, 'alone', 'food:1', { k: 1 }, EARLY);
  for (const id of ['food:1', 'food:gone', 'session:1']) store(db, 'first', id, { k: 1 }, EARLY);
  store(db, 'second', 'food:1', { k: 2 }, LATE);
  store(db, 'second', 'food:gone', null, LATE);
  link(db, 'first', 'sub-a', 'Sam');
  link(db, 'second', 'sub-a', null);
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

it('no migration drops anything', () => {
  for (const file of readdirSync(DIR)) expect(sql(file)).not.toMatch(/\bDROP\b/);
});

it('the baseline changes nothing on a database that has the tables already', () => {
  const before = entries();
  db.load(sql('0001_baseline.sql'));
  expect(entries()).toEqual(before);
});

describe('0002 over old rows', () => {
  it('loses nothing and nobody, and gives nobody a yes', async () => {
    const before = entries();
    migrate('0002');
    expect(entries()).toEqual(before);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
    expect(db.rows('SELECT id FROM devices WHERE person_id IS NULL')).toEqual([]);
    expect(db.rows('SELECT count(*) AS n FROM people')).toEqual([{ n: 3 }]);
    expect(db.rows('SELECT * FROM consents')).toEqual([]);
  });

  it('two phones of one Apple ID share the newest copy of each thing', async () => {
    migrate('0002');
    expect(db.rows("SELECT id, version, deleted, body FROM records WHERE person_id = 'account-of-first' ORDER BY id")).toEqual([
      { id: 'food:1', version: 1, deleted: 0, body: '{"k":2}' },
      { id: 'food:gone', version: 1, deleted: 1, body: null },
      { id: 'session:1', version: 1, deleted: 0, body: '{"k":1}' },
    ]);
    migrate();
    for (const id of ['first', 'second']) expect(await phone(id).held()).toEqual({ 'food:1': { k: 2 }, 'session:1': { k: 1 } });
    expect(Me.parse((await phone('second').send('GET', '/v1/me')).body).signedIn).toBe(true);
    expect(Me.parse((await phone('alone').send('GET', '/v1/me')).body).signedIn).toBe(false);
  });

  it('what a phone sent without ever signing in waits for the sign-in', async () => {
    migrate();
    expect(await phone('alone').held()).toEqual({});
    await phone('alone').signIn('sub-new');
    expect(await phone('alone').held()).toEqual({ profile: { goal: 'gain' }, 'food:1': { k: 1 } });
  });
});

describe('0006, which makes `records` the truth', () => {
  const set = (weightKg: number, more = {}) => ({ weightKg, reps: 5, done: true, ...more });
  const lift = (key: string, ...sets: unknown[]) => ({ name: key, plan: { key }, sets });
  const records = () => db.rows('SELECT * FROM records ORDER BY person_id, id');
  const ids = (like: string) => db.rows('SELECT id FROM records WHERE id LIKE ? ORDER BY id', like).map((r) => r.id);
  const LATER = '2026-12-22T10:00:00.000Z';
  const LATEST = '2026-12-23T10:00:00.000Z';

  beforeEach(() => migrate('0005'));

  it('keeps every set of a workout that holds one lift twice, as an import can, also two sets with one id', async () => {
    const sent = workout('twice', [
      lift('row', set(50.123456789), set(52)),
      { name: 'Typed in', sets: [set(20)] },
      lift('row', set(60), set(61, { id: 'mine' }), set(62, { id: 'mine' })),
    ]);
    store(db, 'first', 'session:twice', sent, LATE);
    migrate();
    expect(ids('set:%')).toEqual([
      'set:mine',
      'set:mine~2',
      'set:twice.row.0',
      'set:twice.row.1',
      'set:twice.row~2.0',
      'set:twice.x1.0',
    ]);
    const { exercises } = (await phone('first').held())['session:twice'] as { exercises: { sets: { weightKg: number }[] }[] };
    expect(exercises.map((e) => e.sets.map((s) => s.weightKg))).toEqual([[50.123456789, 52], [20], [60, 61, 62]]);
  });

  it.each([
    ['a lift that is none, after one that looks checked', [{ key: 'row', name: 'Row', sets: [set(50)] }, 7]],
    ['a set that is none, after a lift that looks checked', [{ key: 'row', name: 'Row', sets: [set(50)] }, lift('curl', 'five')]],
    ['a lift without a list of sets', [lift('row', set(50)), { name: 'Curl', sets: 3 }]],
    ['text for lifts', 'none'],
  ])('leaves a workout with %s as it is, and takes the others apart', async (_, exercises) => {
    const odd = { ...workout('odd'), exercises };
    store(db, 'first', 'session:odd', odd, LATE);
    store(db, 'first', 'session:good', workout('good', [lift('row', set(50))]), LATE);
    migrate();
    expect(ids('set:%')).toEqual(['set:good.row.0']);
    expect((await phone('first').held())['session:odd']).toEqual(odd);
  });

  it('gives a lift and a set a name of their own when what they came with is no name', () => {
    const lifts = [{ name: 'Row', plan: { key: 7 }, sets: [set(50, { id: { a: 1 } }), set(51, { id: 3 })] }];
    store(db, 'first', 'session:n', workout('n', lifts), LATE);
    migrate();
    expect(ids('set:%')).toEqual(['set:n.x0.0', 'set:n.x0.1']);
  });

  it('does not bring back a kind the person has refused, nor sets made from it. One never asked about stays', () => {
    store(db, 'first', 'session:late', workout('late', [lift('row', set(77.7))]), LATE);
    store(db, 'first', 'water:late', { ml: 5 }, LATE);
    store(db, 'alone', 'routine:late', { k: 9 }, LATE);
    db.rows("DELETE FROM records WHERE kind = 'session'");
    db.rows(`INSERT INTO consents VALUES ('account-of-first', 'training', 0, ?, 'x')`, EARLY);
    migrate();
    expect([...ids('session:%'), ...ids('set:%')]).toEqual([]);
    expect(db.rows("SELECT id FROM records WHERE body LIKE '%77.7%'")).toEqual([]);
    expect([...ids('water:%'), ...ids('routine:%')]).toEqual(['water:late', 'routine:late']);
  });

  /** The old server took everything without a sign-in, so such a phone can bring edits and deletions of its own. */
  describe('a phone that never signed in there, says no and then signs in', () => {
    const backup = () => db.rows("SELECT * FROM records WHERE person_id = 'account-of-first' ORDER BY id");
    /** The first phone has a workout with sets in its backup. The other one had this for the same id, later. */
    const joins = async (other: unknown) => {
      store(db, 'first', 'session:w', workout('w', [lift('row', set(50), set(51.5))]), LATER);
      store(db, 'alone', 'session:w', other, LATEST);
      migrate();
      await phone('first').answer('training', true, EARLY);
      const before = backup();
      expect(ids('%:w%')).toHaveLength(other === null ? 4 : 5);
      await phone('alone').answer('training', false, '2026-12-24T10:00:00.000Z');
      expect((await phone('alone').signIn('sub-a')).body.account).toBe('account-of-first');
      return before;
    };

    it('takes its deletion along, because the person made it, and it is later', async () => {
      await joins(null);
      expect(db.rows("SELECT id, body, deleted, edited_at FROM records WHERE id LIKE '%:w%' ORDER BY id")).toEqual(
        ['session:w', 'set:w.row.0', 'set:w.row.1'].map((id) => ({ id, body: null, deleted: 1, edited_at: LATEST })),
      );
      expect(await phone('first').held()).not.toHaveProperty('session:w');
    });

    it('takes nothing out of the backup without one: only its own copy went with the no', async () => {
      const before = await joins(workout('w', [lift('row', set(77.7))]));
      const training = (rows: ReturnType<typeof backup>) => rows.filter((r) => /^(session|set|routine):/.test(String(r.id)));
      expect(training(before)).toHaveLength(4);
      expect(training(backup())).toEqual(training(before));
      expect(db.tablesHolding('77.7')).toEqual([]);
      const { exercises } = (await phone('first').held())['session:w'] as { exercises: { sets: unknown[] }[] };
      expect(exercises).toMatchObject([{ sets: [set(50), set(51.5)] }]);
    });
  });

  describe('a phone the first server gave to somebody else', () => {
    const recordsOf = (person: string) =>
      db.rows('SELECT id FROM records WHERE person_id = ? ORDER BY id', person).map((r) => r.id);
    const [A, B] = ['account-of-first', 'account-of-alone'];
    const parked = () =>
      db
        .rows("SELECT e.id FROM entries e JOIN devices d ON d.id = e.device_id WHERE d.token_hash LIKE 'parked:%' ORDER BY e.id")
        .map((r) => r.id);
    const passOn = () => db.rows('UPDATE devices SET account_id = ? WHERE id = ?', B, 'second');
    const callIn = async () => expect((await phone('second').send('GET', '/v1/me')).body).toMatchObject({ signedIn: true });
    /** 'second' was A's, and wrote food:sure and food:unclear there. Then it was B's, and wrote food:b. Nobody noted when. */
    beforeEach(() => {
      link(db, 'alone', 'sub-b', null);
      store(db, 'second', 'food:sure', { k: 'sure' }, LATE);
      db.rows(
        `INSERT INTO records SELECT person_id, 'food:sure', kind, 1, ?, 1, '{"k":"sure"}', 0, device_id, ? FROM records
         WHERE id = 'food:1' AND person_id = ?`,
        LATE,
        LATE,
        A,
      );
    });
    const unclear = () => {
      store(db, 'second', 'food:unclear', { k: 'unclear' }, LATER);
      passOn();
      store(db, 'second', 'food:b', { k: 'unclear' }, LATEST);
    };
    /** No record, no route, no phone of either person, and a phone that signs in later. */
    const nobodyReads = async () => {
      expect(db.rows("SELECT id FROM records WHERE body LIKE '%unclear%'")).toEqual([]);
      register(db, `new-${db.rows('SELECT id FROM devices').length}`);
      const last = String(db.rows("SELECT id FROM devices WHERE id LIKE 'new-%' ORDER BY rowid DESC LIMIT 1")[0]?.id);
      for (const sub of ['sub-a', 'sub-b']) {
        await phone(last).signIn(sub);
        expect(JSON.stringify(await phone(last).held())).not.toContain('unclear');
      }
      for (const id of ['first', 'alone', 'second'])
        for (const path of ['/v1/entries', '/v1/entries?since=0'])
          expect(JSON.stringify((await phone(id).send('GET', path)).body)).not.toMatch(/unclear|food:b/);
    };

    it.each([
      ['before the first run, and calls between the two', true, true],
      ['before the first run, and calls after both', true, false],
      ['after the first run, and calls before the second', false, true],
      ['after the first run, and calls after both', false, false],
    ])("gives neither person what may be the other one's, when it moved %s", async (_, movedBefore, callsBetween) => {
      if (movedBefore) unclear();
      migrate();
      if (!movedBefore) unclear();
      const all = entries().length;
      if (movedBefore) await nobodyReads();
      if (callsBetween) await callIn();
      for (let run = 0; run < 2; run++) {
        db.load(sql(LAST));
        await callIn();
        await nobodyReads();
        expect(parked()).toEqual(['food:b', 'food:unclear']);
        expect(recordsOf(A)).toContain('food:sure');
        expect(recordsOf(B)).toEqual(['food:1', 'profile']);
      }
      expect(entries()).toHaveLength(all);
      expect(db.rows("SELECT body FROM entries WHERE body LIKE '%unclear%'")).toHaveLength(2);
      expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
    });

    it('takes a no of the first person for no proof, and leaves what is parked alone after any no', async () => {
      unclear();
      db.rows("DELETE FROM records WHERE person_id = ? AND kind = 'food'", A);
      db.rows("INSERT INTO consents VALUES (?, 'food', 0, ?, 'x')", A, LATER);
      migrate();
      await phone('alone').answer('food', false, LATEST);
      db.load(sql(LAST));
      expect(parked()).toEqual(['food:1', 'food:b', 'food:gone', 'food:sure', 'food:unclear']);
      await nobodyReads();
    });

    it('gives the second person what the first server was sent after that, because then it is certain', async () => {
      unclear();
      migrate();
      store(db, 'second', 'food:b2', { k: 'mine' }, '2026-12-24T10:00:00.000Z');
      db.load(sql(LAST));
      expect(recordsOf(B)).toEqual(['food:1', 'food:b2', 'profile']);
      expect(recordsOf(A)).not.toContain('food:b2');
    });

    it('keeps every copy when it moves back and forth', () => {
      unclear();
      migrate();
      const all = entries().length;
      for (const [person, k] of [
        [A, 'two'],
        [B, 'three'],
      ] as const) {
        db.rows("UPDATE devices SET account_id = ? WHERE id = 'second'", person);
        store(db, 'second', 'food:b', { k: `unclear ${k}` }, LATEST);
        db.load(sql(LAST));
      }
      expect(entries()).toHaveLength(all + 2);
      expect(parked().filter((id) => id === 'food:b')).toHaveLength(3);
      expect(db.rows("SELECT id FROM records WHERE body LIKE '%unclear%'")).toEqual([]);
    });
  });

  it('asks for the yes the contract asks for', () => {
    const lists = [...sql(LAST).matchAll(/json_each\('(\{[^']+\})'\) needs/g)].map(
      (m) => JSON.parse(m[1]!) as Record<string, string>,
    );
    expect(lists).toHaveLength(1);
    for (const needs of lists) {
      expect(Object.keys(needs)).toHaveLength(10);
      for (const [kind, yes] of Object.entries(needs)) expect([kind, isKind(kind) && RECORDS[kind].consent]).toEqual([kind, yes]);
    }
  });

  it('gives every row a number of its own, which the clock has passed', () => {
    store(db, 'first', 'session:1', workout('1', [lift('row', set(50), set(51))]), LATER);
    migrate();
    const seqs = records().map((r) => r.seq as number);
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(db.rows('SELECT seq FROM sync_clock')).toEqual([{ seq: Math.max(...seqs) }]);
    expect(Math.min(...seqs)).toBeGreaterThan(1);
  });

  describe('run a second time, once the new server is live', () => {
    beforeEach(() => {
      store(db, 'first', 'session:w', workout('w', [lift('row', set(50), set(51.5))]), LATER);
      migrate();
    });

    it('changes nothing when nothing came in between', () => {
      const before = records();
      db.load(sql(LAST));
      expect(records()).toEqual(before);
    });

    it('takes what the old server was sent in between, and a set that is no longer in a workout goes', async () => {
      store(db, 'first', 'food:late', { k: 9 }, LATEST);
      store(db, 'first', 'session:w', workout('w', [lift('row', set(55))]), LATEST);
      db.load(sql(LAST));
      expect(await phone('first').held()).toMatchObject({
        'food:late': { k: 9 },
        'session:w': { exercises: [{ sets: [set(55)] }] },
      });
      expect(db.rows("SELECT id, version, deleted FROM records WHERE kind = 'set' ORDER BY id")).toEqual([
        { id: 'set:w.row.0', version: 2, deleted: 0 },
        { id: 'set:w.row.1', version: 2, deleted: 1 },
      ]);
    });

    it('leaves nothing but ids of a workout that was removed in between', () => {
      store(db, 'first', 'session:w', null, LATEST);
      db.load(sql(LAST));
      expect(db.rows("SELECT id FROM records WHERE deleted = 1 AND body IS NULL AND id LIKE '%:w%' ORDER BY id")).toHaveLength(3);
      expect(db.tablesHolding('51.5')).toEqual([]);
    });

    it('empties the sets of a workout whose lifts were all taken out', async () => {
      store(db, 'first', 'session:w', workout('w', []), LATEST);
      db.load(sql(LAST));
      expect((await phone('first').held())['session:w']).toEqual(workout('w', []));
      expect(db.tablesHolding('51.5')).toEqual([]);
    });

    it('starts above what went with a no', async () => {
      const first = phone('first');
      await first.answer('food', false, LATER);
      await first.answer('food', true, LATEST);
      store(db, 'first', 'food:again', { k: 1 }, LATEST);
      db.load(sql(LAST));
      expect(db.rows("SELECT version FROM records WHERE id = 'food:again'")).toEqual([{ version: 2 }]);
    });

    /** The empty row stayed at its low version, and other records of its kind went at a higher one. */
    describe('and brings back what was deleted before a no', () => {
      const first = () => phone('first');
      const versionOf = (id: string) => db.rows('SELECT version, deleted FROM records WHERE id = ?', id);
      const edit = (id: string, body: unknown, minute: number) =>
        first().send('POST', '/v1/entries', {
          changes: [{ id, deleted: body === null, body, editedAt: `2026-12-22T11:0${minute}:00.000Z`, baseVersion: minute }],
        });
      const noAndYes = async (kind: 'food' | 'training') => {
        await first().answer(kind, false, '2026-12-22T12:00:00.000Z');
        await first().answer(kind, true, '2026-12-22T13:00:00.000Z');
      };

      it('starts a record above what went', async () => {
        await first().answer('food', true, EARLY);
        for (let i = 1; i < 5; i++) await edit('food:new', food('new', `Soup ${i}`), i);
        await noAndYes('food');
        expect(versionOf('food:gone')).toEqual([{ version: 1, deleted: 1 }]);
        store(db, 'first', 'food:gone', { k: 1 }, LATEST);
        db.load(sql(LAST));
        expect(versionOf('food:gone')).toEqual([{ version: 5, deleted: 0 }]);
      });

      it('starts a set above what went', async () => {
        await first().answer('training', true, EARLY);
        await edit('set:w.row.1', null, 1);
        const kept = (weightKg: number) => ({ ...set(weightKg), id: 'w.row.0', sessionId: 'w', exerciseKey: 'row', order: 0 });
        for (let i = 1; i < 5; i++) await edit('set:w.row.0', kept(50 + i), i);
        await noAndYes('training');
        expect([versionOf('set:w.row.0'), versionOf('set:w.row.1')]).toEqual([[], [{ version: 2, deleted: 1 }]]);
        store(db, 'first', 'session:w', workout('w', [lift('row', set(50), set(51.5))]), LATEST);
        db.load(sql(LAST));
        expect(versionOf('set:w.row.1')).toEqual([{ version: 6, deleted: 0 }]);
      });
    });

    it('never puts an older copy over an edit the new server took', async () => {
      const first = phone('first');
      await first.answer('food', true, EARLY);
      await first.push({ 'food:new': food('new') });
      store(db, 'first', 'food:new', { k: 0 }, LATEST);
      db.load(sql(LAST));
      expect((await first.held())['food:new']).toEqual(food('new'));
    });
  });
});

describe('phones the first server wrote after the migrations', () => {
  beforeEach(() => {
    migrate();
    register(db, 'late');
    store(db, 'late', 'food:late', { k: 9 }, LATE);
  });
  const again = () => db.load(sql(LAST));

  it('a new phone gets its person at its next call', async () => {
    expect((await phone('late').send('GET', '/v1/me')).status).toBe(200);
    expect(db.rows("SELECT person_id FROM devices WHERE id = 'late'")).toEqual([{ person_id: 'late' }]);
  });

  it('a phone that signed in there joins its person, and brings its log', async () => {
    link(db, 'late', 'sub-a', null);
    link(db, 'alone', 'sub-new', null);
    expect(await phone('late').held()).toMatchObject({ 'food:1': { k: 2 } });
    expect(await phone('alone').held()).toMatchObject({ profile: { goal: 'gain' } });
    again();
    expect(await phone('first').held()).toMatchObject({ 'food:1': { k: 2 }, 'food:late': { k: 9 } });
    expect(db.rows('SELECT id FROM devices WHERE person_id IS NULL OR person_id <> account_id')).toEqual([]);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('a no on another phone reaches its rows before it ever calls again', async () => {
    link(db, 'late', 'sub-a', null);
    await phone('first').answer('food', false, LATE);
    expect(db.rows("SELECT id FROM entries WHERE device_id = 'late'")).toEqual([]);
    again();
    expect(db.tablesHolding('food:late')).toEqual([]);
  });

  /** The old server only moves `account_id`, and then takes what the phone sends. It does not note when. */
  it('a phone it gave to somebody else shows nothing unclear to either person, before and after it calls', async () => {
    link(db, 'alone', 'sub-b', null);
    db.rows("UPDATE devices SET account_id = 'account-of-alone' WHERE id = 'second'");
    store(db, 'second', 'food:b', { k: 'b' }, '2026-12-22T10:00:00.000Z');
    again();
    expect(await phone('first').held()).not.toHaveProperty('food:b');
    expect(await phone('second').held()).toEqual({ profile: { goal: 'gain' }, 'food:1': { k: 1 } });
    // Now it has called, and the change stands. The first person still gets nothing of the second.
    expect(db.rows("SELECT person_id FROM devices WHERE id = 'second'")).toEqual([{ person_id: 'account-of-alone' }]);
    register(db, 'new');
    await phone('new').signIn('sub-a');
    expect(await phone('new').held()).not.toHaveProperty('food:b');
    expect(await phone('new').held()).toHaveProperty('session:1');
  });
});
