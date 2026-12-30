/**
 * The contract checks. No test framework, so this runs before the app's own tools are set up.
 * Usage: npm test
 */
import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';

import { LATER, MIGRATIONS } from '../../docs/contracts/db/phone/migrations';
import { schema as phoneSchema } from '../../docs/contracts/db/phone/schema';
import { schema as serverSchema } from '../../docs/contracts/db/server/schema';
import { PHONE_TABLES, SERVER_TABLES } from './tables';
import * as C from '../../src/contracts';

const HERE = path.resolve('docs/contracts');
let failed = 0;
let passed = 0;
function test(name: string, run: () => void) {
  try {
    run();
    passed++;
  } catch (e) {
    failed++;
    console.error(`FAIL  ${name}\n      ${e instanceof Error ? e.message.split('\n').slice(0, 6).join('\n      ') : String(e)}`);
  }
}
const same = (a: unknown, b: unknown, what = '') => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${what} expected ${y?.slice(0, 400)}, got ${x?.slice(0, 400)}`);
};
const ok = (x: unknown, what: string) => {
  if (!x) throw new Error(what);
};

// ---------- databases ----------
const phoneDb = (steps = MIGRATIONS.length) => {
  const db = new Database(':memory:');
  for (const step of MIGRATIONS.slice(0, steps)) db.transaction(() => step.forEach((s) => db.exec(s)))();
  return db;
};
const serverFiles = () => fs.readdirSync(path.join(HERE, 'db/server/migrations')).sort();
const readSql = (dir: string, f: string) => fs.readFileSync(path.join(HERE, 'db/server', dir, f), 'utf8');
const serverDb = (count = serverFiles().length) => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  for (const f of serverFiles().slice(0, count)) db.transaction(() => db.exec(readSql('migrations', f)))();
  return db;
};

interface Col { name: string; type: string; notnull: number; pk: number; dflt_value: string | null }
const tablesOf = (db: Database.Database) =>
  (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all() as { name: string }[]).map((r) => r.name).filter((x) => !/_fts_/.test(x));

/** Columns, defaults, keys, foreign keys and indexes on disk against what Drizzle believes. */
function compare(db: Database.Database, schema: Record<string, SQLiteTable>) {
  for (const t of Object.values(schema)) {
    const cfg = getTableConfig(t);
    const disk = db.prepare(`SELECT name, type, "notnull", pk, dflt_value FROM pragma_table_info(?)`).all(cfg.name) as Col[];
    ok(disk.length, `${cfg.name} is not on disk`);
    const composite = cfg.primaryKeys[0]?.columns.map((c) => c.name) ?? [];
    const norm = (v: unknown) => (v === undefined || v === null ? null : String(typeof v === 'boolean' ? Number(v) : v).replace(/^'|'$/g, ''));
    const want = cfg.columns.map((c) => ({ n: c.name, t: c.getSQLType().toUpperCase(), nn: c.notNull || c.primary, pk: c.primary || composite.includes(c.name), d: norm(c.default) })).sort((a, b) => a.n.localeCompare(b.n));
    const got = disk.map((c) => ({ n: c.name, t: c.type.toUpperCase(), nn: c.notnull === 1 || c.pk > 0, pk: c.pk > 0, d: norm(c.dflt_value) })).sort((a, b) => a.n.localeCompare(b.n));
    same(want, got, `${cfg.name} columns:`);
    const idx = db.prepare(`SELECT name, "unique" AS u FROM pragma_index_list(?) WHERE origin = 'c' ORDER BY name`).all(cfg.name) as { name: string; u: number }[];
    same(cfg.indexes.map((i) => [i.config.name, i.config.unique ? 1 : 0]).sort(), idx.map((i) => [i.name, i.u]).sort(), `${cfg.name} indexes:`);
    for (const i of cfg.indexes) {
      const cols = (db.prepare(`SELECT name FROM pragma_index_info(?) ORDER BY seqno`).all(i.config.name) as { name: string }[]).map((r) => r.name);
      same(i.config.columns.map((c) => (c as { name: string }).name), cols, `${i.config.name} columns:`);
    }
    const fks = db.prepare(`SELECT "from" AS f, "table" AS t, on_delete AS d FROM pragma_foreign_key_list(?) ORDER BY "from"`).all(cfg.name) as { f: string; t: string; d: string }[];
    same(cfg.foreignKeys.map((k) => { const r = k.reference(); return [r.columns[0]!.name, getTableConfig(r.foreignTable).name, (k.onDelete ?? 'no action').toUpperCase()]; }).sort(), fks.map((k) => [k.f, k.t, k.d]).sort(), `${cfg.name} foreign keys:`);
  }
}

test('phone: every step runs, and Drizzle matches the disk', () => compare(phoneDb(), phoneSchema));
test('phone: later drafts run on top', () => { const db = phoneDb(); Object.values(LATER).flat().forEach((s) => db.exec(s)); same(tablesOf(db).filter((t) => !PHONE_TABLES[t]), [], 'tables without a note:'); same(Object.keys(PHONE_TABLES).filter((t) => !tablesOf(db).includes(t)), [], 'notes without a table:'); });
test('phone: step 1 is the shipped one', () => {
  const shipped = fs.readFileSync(path.join(HERE, '../../src/data/db/migrations.ts'), 'utf8');
  for (const s of MIGRATIONS[0]!) ok(shipped.includes(s), `changed: ${s.slice(0, 60)}`);
});
test('server: every file runs with foreign keys on, and Drizzle matches', () => compare(serverDb(), serverSchema));
test('server: later drafts run on top', () => {
  const db = serverDb();
  for (const f of fs.readdirSync(path.join(HERE, 'db/server/later'))) db.exec(readSql('later', f));
  same(tablesOf(db).filter((t) => !SERVER_TABLES[t]), [], 'tables without a note:');
  same(Object.keys(SERVER_TABLES).filter((t) => !tablesOf(db).includes(t)), [], 'notes without a table:');
});
test('server: 0001 is the live schema, and running it on the live database changes nothing', () => {
  same(readSql('migrations', '0001_baseline.sql'), fs.readFileSync(path.join(HERE, 'db/server/migrations/0001_baseline.sql'), 'utf8'));
  const db = serverDb(1);
  db.exec(readSql('migrations', '0001_baseline.sql'));
});
test('server: 0002 moves people and the newest copy of each entry', () => {
  const db = serverDb(1);
  db.exec(`INSERT INTO accounts VALUES ('A', 'sub', 'Sam', '2026-12-01T00:00:00.000Z');
    INSERT INTO devices VALUES ('d1', 'h1', 'A', '2026-12-01T00:00:00.000Z'), ('d2', 'h2', 'A', '2026-12-02T00:00:00.000Z'), ('d3', 'h3', NULL, '2026-12-03T00:00:00.000Z');
    INSERT INTO entries VALUES ('d1', 'food:1', 'food', '{"n":1}', 0, '2026-12-01T00:00:00.000Z'), ('d2', 'food:1', 'food', '{"n":2}', 0, '2026-12-05T00:00:00.000Z'), ('d1', 'food:2', 'food', NULL, 1, '2026-12-01T00:00:00.000Z'), ('d3', 'profile', 'profile', '{}', 0, '2026-12-03T00:00:00.000Z');`);
  db.exec(readSql('migrations', '0002_people.sql'));
  same(db.prepare(`SELECT id, apple_sub FROM people ORDER BY id`).all(), [{ id: 'A', apple_sub: 'sub' }, { id: 'd3', apple_sub: null }]);
  same(db.prepare(`SELECT person_id p, id, body, deleted d, version v FROM records ORDER BY p, id`).all(), [{ p: 'A', id: 'food:1', body: '{"n":2}', d: 0, v: 1 }, { p: 'A', id: 'food:2', body: null, d: 1, v: 1 }, { p: 'd3', id: 'profile', body: '{}', d: 0, v: 1 }]);
  same(db.prepare(`SELECT id, person_id FROM devices ORDER BY id`).all(), [{ id: 'd1', person_id: 'A' }, { id: 'd2', person_id: 'A' }, { id: 'd3', person_id: 'd3' }]);
});
test('server: deleting a person deletes every row about them', () => {
  const db = serverDb();
  const cols = tablesOf(db).filter((t) => (db.prepare(`SELECT name FROM pragma_table_info(?)`).all(t) as { name: string }[]).some((c) => c.name === 'person_id') && t !== 'devices');
  for (const t of cols) ok((db.prepare(`SELECT on_delete d FROM pragma_foreign_key_list(?) WHERE "from" = 'person_id'`).get(t) as { d: string } | undefined)?.d === 'CASCADE', `${t}.person_id does not cascade`);
});
test('server: the read-a-page query uses its index', () => {
  const plan = serverDb().prepare(`EXPLAIN QUERY PLAN SELECT * FROM records WHERE person_id = ? AND (seq, id) > (?, ?) ORDER BY seq, id LIMIT 500`).all('p', 1, '') as { detail: string }[];
  ok(plan.every((p) => /records_seq/.test(p.detail)), plan.map((p) => p.detail).join('; '));
});
test('server: food search finds a word start and a misspelt accent', () => {
  const db = serverDb();
  db.exec(`INSERT INTO foods (id, source, kind, name, serving_label, kcal, confirmed, checked_at) VALUES ('fdc:1', 'usda', 'basic', 'Chicken breast, roasted', '100 g', 165, 1, ''), ('chain:2', 'chain', 'dish', 'Crème brûlée', '1 cup', 300, 1, '')`);
  const find = (q: string) => (db.prepare(`SELECT f.id FROM foods_fts JOIN foods f ON f.rowid = foods_fts.rowid WHERE foods_fts MATCH ? ORDER BY bm25(foods_fts)`).all(q) as { id: string }[]).map((r) => r.id);
  same(find('chic*'), ['fdc:1']);
  same(find('creme*'), ['chain:2']);
});
test('server: Open Food Facts stays in a database of its own', () => {
  const db = new Database(':memory:');
  for (const f of fs.readdirSync(path.join(HERE, 'db/server/off'))) db.exec(readSql('off', f));
  same(tablesOf(db), ['products']);
  ok(!/off'/.test(readSql('migrations', '0005_foods.sql')), 'off is a source in our own table');
});
test('phone: chat search follows every write', () => {
  const db = phoneDb();
  const put = db.prepare(`INSERT INTO records (kind, id, body, edited_at) VALUES ('coach_message', 'm1', ?, '') ON CONFLICT (kind, id) DO UPDATE SET body = excluded.body`);
  const hits = (q: string) => (db.prepare(`SELECT id FROM coach_fts WHERE coach_fts MATCH ?`).all(q) as unknown[]).length;
  put.run(JSON.stringify({ text: 'You slept 6 hours' }));
  same(hits('slept'), 1);
  put.run(JSON.stringify({ text: 'Easy run' }));
  same([hits('slept'), hits('run')], [0, 1]);
  db.exec(`UPDATE records SET deleted = 1, body = NULL WHERE id = 'm1'`);
  same(hits('run'), 0);
});

// ---------- moving a real version 1 log ----------
const plan = (key: string, name: string) => ({ key, exerciseId: name.toLowerCase().replace(/ /g, '-'), name, liftType: 'compound' as const, equipment: 'barbell', lowerBody: false, sets: 2, repMin: 6, repMax: 8, stepKg: null, restSec: null, warmups: null, superset: null });
const session = {
  id: 's1', kind: 'lift' as const, title: 'Push', day: '2026-12-20', startedAt: '2026-12-20T23:00:00.000Z', endedAt: '2026-12-21T00:00:00.000Z',
  exercises: [
    { name: 'Bench Press', exerciseId: 'bench-press', plan: plan('k1', 'Bench Press'), note: 'Slow "down"', sets: [{ weightKg: 92.98643585, reps: 8, done: true, kind: 'work' as const, rir: 2 }, { weightKg: 92.98643585, reps: 7, done: true, rir: null, style: 'drop' as const, drop: { weightKg: 60, reps: 9 } }] },
    { name: 'Typed in', sets: [{ weightKg: null, reps: null, done: false }] },
    { name: 'Skipped', plan: plan('k3', 'Skipped'), skipped: true, sets: [] },
  ],
  run: null, mobility: null, notes: '', program: { programId: null, routineId: 'r', dayIndex: null, week: null, deload: false }, health: { status: 'saved' as const, workoutId: 'X', kcal: 320 },
};
const food = { id: 'f1', day: '2026-12-20', at: '2026-12-20T18:00:00.000Z', meal: 'lunch', item: { key: 'quick:soup:200', name: 'Soup', brand: null, servingLabel: '1 cup', perServing: { kcal: 200, proteinG: 10, carbsG: null, fatG: null }, barcode: null }, quantity: 1, source: 'quick' };
const profile = { sex: null, birthYear: null, heightCm: null, weightKg: null, targetWeightKg: null, goal: 'maintain', intensity: 'steady', focus: 'general', activity: 'moderate', weightUnit: 'lb', workoutTime: null, notificationsPerDay: 2, waterTargetMl: 2500, noLossTargets: false };

test('phone: step 2 keeps every set, food, check and routine, and each new record passes its contract', () => {
  const db = phoneDb(1);
  const put = (sqlText: string, ...v: unknown[]) => db.prepare(sqlText).run(...v);
  put(`INSERT INTO food_entries VALUES (?, ?, ?, ?)`, food.id, food.day, food.at, JSON.stringify(food));
  put(`INSERT INTO workout_sessions VALUES (?, ?, ?, ?, ?)`, session.id, session.day, session.startedAt, session.endedAt, JSON.stringify(session));
  put(`INSERT INTO workout_sessions VALUES ('s2', '2026-12-21', '2026-12-21T10:00:00.000Z', NULL, ?)`, JSON.stringify({ ...session, id: 's2', endedAt: null, exercises: [] }));
  put(`INSERT INTO recovery_checks VALUES ('2026-12-20', ?)`, JSON.stringify({ day: '2026-12-20', viewedAt: null, feel: 4, waterMl: 750 }));
  put(`INSERT INTO kv VALUES ('profile', ?, 1766275200000), ('outbox', '{"v":{}}', 1), ('routines', ?, 1766275200000)`, JSON.stringify({ v: profile }), JSON.stringify({ v: [{ id: 'r1', name: 'Push', exercises: [plan('k1', 'Bench Press')], order: 0 }] }));
  db.transaction(() => MIGRATIONS[1]!.forEach((s) => db.exec(s)))();
  const rows = db.prepare(`SELECT kind, id, parent, body, edited_at e, dirty FROM records ORDER BY kind, id`).all() as { kind: C.Kind; id: string; parent: string | null; body: string; e: string; dirty: number }[];
  same(rows.map((r) => r.kind).sort(), ['check', 'food', 'profile', 'routine', 'session', 'session', 'set', 'set', 'set', 'water']);
  for (const r of rows) {
    const res = C.checkBody(r.kind, JSON.parse(r.body));
    ok(res.ok, `${r.kind} ${r.id} fails at ${res.ok ? '' : res.field}`);
    ok(C.IsoTime.safeParse(r.e).success, `${r.kind} edited_at ${r.e}`);
  }
  const head = JSON.parse(rows.find((r) => r.kind === 'session' && r.id === 's1')!.body);
  const sets = rows.filter((r) => r.kind === 'set').map((r) => JSON.parse(r.body));
  // SQL and TypeScript must split a session the same way.
  const ts = C.splitSession(session as never);
  same(sort(head), sort(ts.session), 'session head:');
  same(sort(sets), sort([...ts.sets].sort((a, b) => a.id.localeCompare(b.id))), 'sets:');
  const back = C.joinSession(head, sets);
  same(sort(back.exercises.map((e) => ({ ...e, sets: e.sets.map(({ id: _id, ...s }) => s) }))), sort(session.exercises), 'joined again:');
});
function sort(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sort);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sort(v)]));
  return x;
}

// ---------- sync ----------
const NOW = '2026-12-29T12:00:00.000Z';
const at = (h: number) => `2026-12-29T${String(h).padStart(2, '0')}:00:00.000Z`;
test('sync: first, next, same, stale and newer edits', () => {
  same(C.judge({ editedAt: at(9), baseVersion: 0 }, null, NOW), { take: true, version: 1, editedAt: at(9) });
  same(C.judge({ editedAt: at(10), baseVersion: 1 }, { version: 1, editedAt: at(9) }, NOW), { take: true, version: 2, editedAt: at(10) });
  same(C.judge({ editedAt: at(9), baseVersion: 0 }, { version: 1, editedAt: at(9) }, NOW), { take: false, why: 'same', version: 1 });
  same(C.judge({ editedAt: at(8), baseVersion: 1 }, { version: 2, editedAt: at(10) }, NOW), { take: false, why: 'stale', version: 2 });
  same(C.judge({ editedAt: at(11), baseVersion: 1 }, { version: 2, editedAt: at(10) }, NOW), { take: true, version: 3, editedAt: at(11) });
});
test('sync: a clock in the future is cut to now, a slow clock still edits its own record', () => {
  same(C.judge({ editedAt: '2030-01-01T00:00:00.000Z', baseVersion: 0 }, null, NOW), { take: true, version: 1, editedAt: NOW });
  same(C.judge({ editedAt: at(1), baseVersion: 2 }, { version: 2, editedAt: at(10) }, NOW), { take: true, version: 3, editedAt: at(10) });
});
test('sync: the installed app, which sends neither time nor version, still works', () => {
  ok(C.Change.safeParse({ id: 'food:1', deleted: false, body: {} }).success, 'old change refused');
  same(C.judge({}, { version: 4, editedAt: at(10) }, NOW), { take: true, version: 5, editedAt: NOW });
});
test('sync: any order of two edits ends on the later one', () => {
  for (const order of [[at(9), at(10)], [at(10), at(9)]]) {
    let s: C.Stored | null = null;
    for (const e of order) { const v = C.judge({ editedAt: e, baseVersion: 0 }, s, NOW); if (v.take) s = { version: v.version, editedAt: v.editedAt }; }
    same(s!.editedAt, at(10));
  }
});

// ---------- records, consent, settings ----------
const acceptance = JSON.parse(fs.readFileSync(path.join(HERE, '../acceptance.json'), 'utf8')) as { criteria: { id: string }[] };
const features = new Set(acceptance.criteria.map((c) => c.id.split('-')[0]!));
test('every record, table and endpoint traces to a feature in acceptance.json', () => {
  const all = [...Object.entries(C.RECORDS), ...Object.entries(PHONE_TABLES), ...Object.entries(SERVER_TABLES), ...Object.entries(C.ENDPOINTS), ...Object.entries(C.DECISIONS)];
  same(all.filter(([, v]) => !features.has(v.feature)).map(([k, v]) => `${k}: ${v.feature}`), []);
});
test('a record never ships before the consent it needs', () => {
  const order = ['R1', 'R1.1', 'R1.2', 'LATER', 'HELD'];
  for (const [k, r] of Object.entries(C.RECORDS)) ok(order.indexOf(C.CONSENTS[r.consent].release) <= order.indexOf(r.release), `${k} ships before ${r.consent}`);
});
test('what the coach may not see', () => {
  for (const k of ['medicine', 'medicine_log', 'photo', 'route', 'figure'] as const) ok(!C.RECORDS[k].coach, k);
  for (const [name, t] of Object.entries(C.COACH_TOOLS)) for (const kind of t.kinds) ok(C.RECORDS[kind].coach, `${name} reads ${kind}`);
});
test('where a place is never enters a record, so no backup can hold it', () => {
  for (const [k, r] of Object.entries(C.RECORDS)) ok(!/"(lat|lon|latitude|longitude)"/.test(JSON.stringify(z.toJSONSchema(r.schema, { unrepresentable: 'any' }))), `${k} holds coordinates`);
  ok(PHONE_TABLES.pins!.leaves === 'Never', 'pins leave the phone');
});
test('ids on the wire', () => {
  same(C.readSyncId('set:s1.k:1.0'), { kind: 'set', id: 's1.k:1.0' });
  same(C.readSyncId('profile'), { kind: 'profile', id: 'profile' });
  same(C.readSyncId('nonsense:1'), null);
  same(C.syncId('food', 'a'), 'food:a');
  same(C.syncId('profile', 'profile'), 'profile');
});
test('every setting accepts its own default and refuses a wrong type', () => {
  for (const [k, d] of Object.entries(C.SETTINGS)) { ok(C.checkSetting(k, d.default), k); ok(!C.checkSetting(k, {}), k); }
  ok(C.checkSetting('sport.climb.tries', false), 'per sport');
});
test('nothing leaves the phone by default: every switch that sends data starts off', () => {
  for (const k of ['privacy.crash', 'privacy.usage'] as const) same(C.SETTINGS[k].default, false, k);
  same(Object.keys(C.SETTINGS).filter((k) => /^(send|backup\.on)/.test(k)), [], 'consent is not a setting:');
});
test('safety: no target under the floor, no loss over 1% a week', () => {
  const t = { from: '2026-12-29', kcal: 1499, proteinG: 140, carbsG: 100, fatG: 50, adjustKcal: 0, basis: { sex: 'male', restingKcal: 1400 } };
  ok(!C.FoodTarget.safeParse(t).success, '1,499 for a man');
  ok(!C.FoodTarget.safeParse({ ...t, kcal: 1700, basis: { sex: 'male', restingKcal: 1780 } }).success, 'under resting energy');
  ok(C.FoodTarget.safeParse({ ...t, kcal: 1200, basis: { sex: 'female', restingKcal: 1150 } }).success, '1,200 for a woman');
  const g = { id: 'g', direction: 'lose', startedOn: '2026-12-29', endedOn: null, startWeightKg: 80, landKg: { low: 72, high: 75 }, pace: { low: 0.4, high: 1.1 }, watch: [], holds: true, better: [] };
  ok(!C.GoalRecord.safeParse(g).success, '1.1% a week');
});
test('coach: asks first for everything by default', () => {
  same(C.CoachPrefs.parse(C.DEFAULT_COACH), C.DEFAULT_COACH);
  same([...new Set(Object.values(C.DEFAULT_COACH.may))], ['ask']);
});

// ---------- the model's tools ----------
const BANNED = ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'maxItems', 'oneOf', 'not', 'nullable', 'example', '$ref'];
test('tools: only JSON Schema that strict mode accepts, and nothing that writes', () => {
  const tools = C.modelTools();
  same(tools.length, 24);
  same(C.modelTools({ route: 'light' }).map((t) => t.name).sort(), ['escalate', 'get_food_log', 'memory', 'propose_food_log', 'propose_reminder', 'propose_water', 'search_food']);
  // The lighter model takes at most 20 strict tools and 16 nullable fields.
  const lighter = C.modelTools({ lighterModel: true }).filter((t) => 'strict' in t);
  ok(lighter.length <= 20, `${lighter.length} strict tools`);
  const unions = JSON.stringify(lighter.map((t) => t.input_schema)).match(/"anyOf"/g)?.length ?? 0;
  ok(unions <= 16, `${unions} nullable fields`);
  same(tools.length, Object.keys(C.COACH_TOOLS).length);
  const walk = (n: unknown, where: string) => {
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${where}[${i}]`));
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (!where.endsWith('.properties')) {
      for (const b of BANNED) ok(!(b in o), `${where} uses ${b}`);
      if (o.type === 'object') { ok(o.additionalProperties === false, `${where} lacks additionalProperties: false`); same([...((o.required as string[]) ?? [])].sort(), Object.keys((o.properties as object) ?? {}).sort(), `${where} required:`); }
      if ('anyOf' in o) ok(!('type' in o) && !('properties' in o), `${where} mixes anyOf and type`);
      if (typeof o.pattern === 'string') ok(!/\\b|\(\?[=!<]/.test(o.pattern), `${where} pattern`);
    }
    for (const [k, v] of Object.entries(o)) walk(v, `${where}.${k}`);
  };
  for (const t of tools) { walk(t.input_schema, t.name); ok(!/^(set|delete|write|send)_/.test(t.name), t.name); }
});
test('tools: every change has a permission, and pain and illness cannot be switched off', () => {
  for (const [k, t] of Object.entries(C.COACH_TOOLS) as [string, C.CoachTool][]) ok((t.effect === 'propose') === Boolean(t.area), k);
  same(Object.entries(C.COACH_TOOLS).filter(([, t]) => 'always' in t).map(([k]) => k), ['propose_pain', 'propose_pause']);
});

// ---------- decision models ----------
test('decisions: a way out, a fallback and a threshold for every question', () => {
  for (const [name, d] of Object.entries(C.DECISIONS) as [C.DecisionName, C.Decision][]) {
    const qs = C.openQuestion(name, { a: 'A' });
    ok(C.DecisionRequest.safeParse({ model: C.DECISION_MODEL.selector, state: 'x', questions: qs }).success, `${name} is not a valid request`);
    for (const [q, def] of Object.entries(qs)) {
      if (def.type === 'choice') ok('other' in def.criteria || 'none' in def.criteria, `${name}.${q} has no way out`);
      ok(q in d.need, `${name}.${q} has no threshold`);
      ok(q in d.fallback, `${name}.${q} has no fallback`);
    }
  }
});
test('decisions: before tuning only the careful answers count', () => {
  const p = (noul: number) => ({ type: 'noul' as const, noul });
  same(C.settle('coach.route', 'red_flag', p(0.25)), { value: true, by: 'model', p: 0.25 });
  same(C.settle('coach.route', 'red_flag', p(0.1)).value, false);
  same(C.settle('coach.route', 'needs_full', p(0.01)).value, true);
  same(C.settle('coach.check_change', 'matches', p(0.99)).by, 'fallback');
});
test('decisions: untuned, unsure and missing answers all take the fallback', () => {
  const a: C.Answer = { type: 'choice', choice: 'chat', probabilities: { chat: 0.99 }, confidence: 0.9 };
  same(C.settle('coach.route', 'intent', a), { value: 'other', by: 'fallback', p: 0.99 });
  same(C.settle('coach.route', 'intent', undefined), { value: 'other', by: 'fallback', p: null });
});

// ---------- endpoints ----------
test('endpoints: paths, limits and errors are complete', () => {
  for (const [key, e] of Object.entries(C.ENDPOINTS) as [string, C.Endpoint][]) {
    const inPath = [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
    same(Object.keys(e.params?.shape ?? {}).sort(), inPath.sort(), `${key} path:`);
    if (e.body) ok(e.maxKb && e.errors.includes('bad_request'), `${key} needs maxKb and bad_request`);
    if (e.paid) ok(e.errors.includes('plan_required') && e.errors.includes('cap_reached') && e.consent, `${key} is paid`);
    if (e.consent) ok(e.errors.includes('consent_required'), `${key} needs consent_required`);
    if (e.ok.status === 200 && e.release !== 'LATER') ok(e.ok.body || e.ok.stream || e.ok.says, `${key} has no answer`);
  }
});
test('the installed app still fits: its requests and what it reads', () => {
  ok(C.AppleSignIn.safeParse({ identityToken: 't', name: null }).success, 'sign-in');
  ok(C.PushRequest.safeParse({ changes: [{ id: 'food:1', deleted: false, body: food }] }).success, 'push');
  z.object({ accepted: z.array(z.string()) }).parse(C.PushResponse.parse({ accepted: ['food:1'] }));
});

console.log(`${passed} checks passed${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
