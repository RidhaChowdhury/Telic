/**
 * Makes openapi.yaml, and the parts of SCHEMA.md and API_SPEC.md between "made by" marks, from the
 * contracts. Without --write it only compares and fails if a file is out of date.
 */
import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { stringify } from 'yaml';
import { z } from 'zod';

import { LATER, MIGRATIONS } from '../../docs/contracts/db/phone/migrations';
import { PHONE_TABLES, SERVER_TABLES, type TableNote } from './tables';
import * as C from '../../src/contracts';

const HERE = path.resolve('docs/contracts');
const DOCS = path.resolve(HERE, '..');
const write = process.argv.includes('--write');
type Json = Record<string, unknown>;

// ---------- JSON Schema ----------
const strip = { override: ({ jsonSchema }: { jsonSchema: Json }) => { delete jsonSchema.readOnly; delete jsonSchema.id; delete jsonSchema.$schema; } } as const;
const toRefs = (n: unknown): unknown => {
  if (Array.isArray(n)) return n.map(toRefs);
  if (!n || typeof n !== 'object') return n;
  // "anything, or null" is just anything.
  if ('anyOf' in n && (n.anyOf as Json[]).some((x) => Object.keys(x).length === 0)) return {};
  return Object.fromEntries(Object.entries(n).filter(([k]) => k !== '$defs' && k !== '$schema' && k !== '$id').map(([k, v]) => [k, k === '$ref' ? String(v).replace('#/$defs/', '#/components/schemas/') : k === 'example' ? v : toRefs(v)]));
};
const all = z.toJSONSchema(z.globalRegistry, { uri: (id: string) => `#/$defs/${id}`, io: 'input', ...strip } as never) as unknown as { schemas: Record<string, Json> };
const schemas = Object.fromEntries(Object.entries(all.schemas).filter(([k]) => !k.startsWith('__')).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, toRefs(v) as Json]));
const refTo = (s: z.ZodType): Json => {
  const id = (z.globalRegistry.get(s) as { id?: string } | undefined)?.id;
  return id ? { $ref: `#/components/schemas/${id}` } : (toRefs(z.toJSONSchema(s, { io: 'input', ...strip } as never)) as Json);
};

// ---------- openapi.yaml ----------
function openapi(): string {
  const paths: Record<string, Json> = {};
  for (const [key, e] of Object.entries(C.ENDPOINTS) as [string, C.Endpoint][]) {
    const [method, route] = key.split(' ') as [string, string];
    const params = [
      ...Object.entries(e.params?.shape ?? {}).map(([name, s]) => ({ name, in: 'path', required: true, schema: refTo(s as z.ZodType) })),
      ...Object.entries(e.query?.shape ?? {}).map(([name, s]) => ({ name, in: 'query', required: !(s as z.ZodType).safeParse(undefined).success, schema: refTo(s as z.ZodType) })),
    ];
    const says = [
      e.release === 'R1' ? null : `Ships in ${e.release}. Not built before that.`,
      e.consent ? `Needs the \`${e.consent}\` consent.` : null,
      e.paid ? 'Paid, after the free taste.' : null,
      `About ${e.perMinute.limit} a minute per ${e.perMinute.by}.`,
      `Sent twice: ${e.twice}.`,
      e.maxKb ? `At most ${e.maxKb} KB.` : null,
    ].filter(Boolean);
    const codes = [...new Set([...(e.auth === 'none' ? [] : ['unauthorized' as const]), ...e.errors, 'rate_limited' as const, 'server_error' as const])];
    const byStatus = new Map<number, C.ErrorCode[]>();
    for (const c of codes) byStatus.set(C.ERRORS[c].status, [...(byStatus.get(C.ERRORS[c].status) ?? []), c]);
    const okBody = e.ok.stream ? { content: { 'text/event-stream': { schema: refTo(e.ok.stream) } } } : e.ok.body ? { content: { 'application/json': { schema: refTo(e.ok.body) } } } : {};
    paths[route] ??= {};
    paths[route][method.toLowerCase()] = {
      operationId: `${method.toLowerCase()}${route.replace('/v1', '').replace(/[/{}-]+(\w)?/g, (_, c: string | undefined) => (c ?? '').toUpperCase())}`,
      summary: e.summary,
      description: says.join(' '),
      tags: [e.feature],
      'x-release': e.release,
      ...(e.inUse && { 'x-in-use-by-installed-app': true }),
      security: e.auth === 'none' ? [] : [{ [e.auth === 'hook' ? 'hook' : 'token']: [] }],
      ...(params.length && { parameters: params }),
      ...(e.body && { requestBody: { required: true, content: { 'application/json': { schema: refTo(e.body) } } } }),
      responses: {
        [e.ok.status]: { description: e.ok.says ?? (e.ok.stream ? 'Events until `need`, `done` or `error`' : e.ok.body ? 'Done' : 'Done, nothing to say'), ...okBody },
        ...Object.fromEntries([...byStatus].sort(([a], [b]) => a - b).map(([status, cs]) => [status, { description: cs.map((c) => `\`${c}\`: ${C.ERRORS[c].means}`).join('. '), content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } }])),
      },
    };
  }
  const used = new Set((Object.values(C.ENDPOINTS) as C.Endpoint[]).map((e) => e.feature));
  const doc = {
    openapi: '3.1.1',
    info: { title: 'Telic API', version: '1.0.0', summary: 'Backup, coach, food and entitlement for the Telic iPhone app', description: 'Made from src/contracts/api. Do not edit by hand.' },
    servers: [{ url: 'https://telic-api.ridha-pulse.workers.dev', description: 'Live today, and kept as long as an installed app uses it' }, { url: 'https://api.telicapp.com', description: 'Ours, from the first public build on' }],
    tags: [...used].sort().map((name) => ({ name, description: `Criteria ${name}-* in acceptance.json` })),
    paths,
    components: {
      securitySchemes: {
        token: { type: 'http', scheme: 'bearer', description: 'The 64-character token from POST /v1/devices. Endpoints for a person also need that phone to be signed in with Apple' },
        hook: { type: 'http', scheme: 'bearer', description: 'The secret set in RevenueCat for its webhook' },
      },
      schemas: usedSchemas(paths),
    },
  };
  return `# Made by scripts/contracts/docs.ts from src/contracts/api/endpoints.ts. Do not edit.\n${stringify(doc, { lineWidth: 0, aliasDuplicateObjects: false })}`;
}
/** Only what an endpoint reaches, plus the record bodies that travel inside /v1/entries. */
function usedSchemas(paths: unknown) {
  const keep = new Set<string>(['ApiError']);
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== 'object') return;
    for (const [k, v] of Object.entries(n)) {
      if (k === '$ref' && typeof v === 'string') {
        const id = v.split('/').pop()!;
        if (!keep.has(id)) { keep.add(id); visit(schemas[id]); }
      } else visit(v);
    }
  };
  visit(paths);
  visit(schemas.ApiError);
  return Object.fromEntries(Object.entries(schemas).filter(([k]) => keep.has(k)));
}

// ---------- tables ----------
const clean = (s: string) => s.replace(/\|/g, '\\|');
function tableDocs(db: Database.Database, notes: Readonly<Record<string, TableNote>>, server: boolean, keep: (n: TableNote) => boolean): string {
  const out: string[] = [];
  for (const [name, note] of Object.entries(notes)) {
    if (!keep(note)) continue;
    const cols = db.prepare(`SELECT name, type, "notnull" nn, pk, dflt_value d FROM pragma_table_info(?)`).all(name) as { name: string; type: string; nn: number; pk: number; d: string | null }[];
    const fks = db.prepare(`SELECT "from" f, "table" t, on_delete od FROM pragma_foreign_key_list(?)`).all(name) as { f: string; t: string; od: string }[];
    const idx = (db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name`).all(name) as { name: string; sql: string }[]).map((i) => i.sql.replace(/^CREATE (UNIQUE )?INDEX \w+ ON \w+ /, (_, u: string | undefined) => (u ? 'unique ' : '')).replace(/\s+/g, ' '));
    out.push(`#### \`${name}\``, '', `${note.holds}. **Kept:** ${note.kept.charAt(0).toLowerCase()}${note.kept.slice(1)}.${server || !note.leaves ? '' : ` **Leaves the phone:** ${note.leaves.charAt(0).toLowerCase()}${note.leaves.slice(1)}.`}`, '');
    if (cols.length && !/_fts$/.test(name)) {
      out.push('| Column | Type | Rules |', '|---|---|---|');
      for (const c of cols) {
        const fk = fks.find((f) => f.f === c.name);
        const rules = [c.pk ? (cols.filter((x) => x.pk).length > 1 ? `key ${c.pk}` : 'key') : null, c.nn || c.pk ? null : 'may be null', c.d === null ? null : `default ${c.d}`, fk ? `${fk.t}${fk.od === 'CASCADE' ? ', deleted with it' : ''}` : null].filter(Boolean);
        out.push(`| \`${c.name}\` | ${c.type.toLowerCase()} | ${clean(rules.join(', '))} |`);
      }
      if (idx.length) out.push('', `Indexes: ${idx.map((i) => `\`${i}\``).join(', ')}.`);
      out.push('');
    }
  }
  return out.join('\n').trim();
}
const phone = new Database(':memory:');
MIGRATIONS.flat().forEach((s) => phone.exec(s));
Object.values(LATER).flat().forEach((s) => phone.exec(s));
const server = new Database(':memory:');
for (const dir of ['migrations', 'later']) for (const f of fs.readdirSync(path.join(HERE, 'db/server', dir)).sort()) server.exec(fs.readFileSync(path.join(HERE, 'db/server', dir, f), 'utf8'));

// ---------- record shapes ----------
function kindOf(s: Json, depth = 0): string {
  if (typeof s.$ref === 'string') {
    const id = s.$ref.split('/').pop()!;
    return ({ DayKey: 'day', IsoTime: 'time', ClockTime: 'HH:MM', RecordId: 'id', SportId: 'sport id' } as Record<string, string>)[id] ?? id;
  }
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (Array.isArray(s.enum)) return (s.enum as unknown[]).join(' / ');
  const any = (s.anyOf ?? s.oneOf) as Json[] | undefined;
  if (any) { const real = any.filter((x) => x.type !== 'null'); return `${real.map((x) => kindOf(x, depth)).join(' or ')}${real.length < any.length ? ', or null' : ''}`; }
  const range = (lo: unknown, hi: unknown) => (lo !== undefined && hi !== undefined && Math.abs(Number(hi)) < 1e15 && Math.abs(Number(lo)) < 1e15 ? ` ${lo} to ${hi}` : lo !== undefined && Math.abs(Number(lo)) < 1e15 ? ` from ${lo}` : '');
  switch (s.type) {
    case 'string': return `text${s.maxLength ? ` up to ${s.maxLength}` : ''}`;
    case 'integer': return `whole${range(s.minimum, s.maximum)}`;
    case 'number': return `number${range(s.minimum ?? s.exclusiveMinimum, s.maximum)}${s.multipleOf ? `, steps of ${s.multipleOf}` : ''}`;
    case 'boolean': return 'yes or no';
    case 'array': return Array.isArray(s.prefixItems) ? `[${(s.prefixItems as Json[]).map((x) => kindOf(x)).join(', ')}]` : `list of ${kindOf(s.items as Json, depth)}${s.maxItems ? `, max ${s.maxItems}` : ''}`;
    case 'object': {
      if (!s.properties) return 'map';
      const inner = Object.entries(s.properties as Record<string, Json>).map(([k, v]) => `${k}${((s.required as string[]) ?? []).includes(k) ? '' : '?'}`).join(', ');
      return `{ ${inner} }`;
    }
    default: return 'any';
  }
}
function shape(id: string): string {
  const s = schemas[id]!;
  if (!s.properties) return kindOf(s);
  const rows = Object.entries(s.properties as Record<string, Json>);
  const req = new Set((s.required as string[]) ?? []);
  const w = Math.max(...rows.map(([k]) => k.length)) + 2;
  return rows.map(([k, v]) => `${`${k}${req.has(k) ? '' : '?'}`.padEnd(w)}${kindOf(v)}`).join('\n');
}
const idOf = (s: z.ZodType) => (z.globalRegistry.get(s) as { id: string }).id;

const isR1 = (n: { release: string }) => n.release === 'R1';
const eventTable = (id: string) => ['| Event | Carries | Means |', '|---|---|---|', ...(schemas[id]!.oneOf as Json[]).map((o) => { const p = o.properties as Record<string, Json>; return `| \`${String(p.type!.const)}\` | ${Object.entries(p).filter(([k]) => k !== 'type').map(([k, v]) => `${k}: ${kindOf(v)}`).join('; ')} | ${String(o.description ?? '')} |`; })].join('\n');
const blocks: Record<string, () => string> = {
  'records-table': () => ['| Kind | Shape | Release | Yes it needs | Coach may read |', '|---|---|---|---|---|', ...Object.entries(C.RECORDS).map(([k, r]) => `| \`${k}\`${'single' in r ? ' (one)' : ''} | ${idOf(r.schema)} | ${r.release} | ${r.consent} | ${r.coach ? 'yes' : '**no**'} |`)].join('\n'),
  'record-shapes': () => {
    const top = [...new Set(Object.values(C.RECORDS).map((r) => idOf(r.schema)))];
    const parts = new Set<string>();
    const visit = (n: unknown): void => { if (Array.isArray(n)) return n.forEach(visit); if (n && typeof n === 'object') for (const [k, v] of Object.entries(n)) { if (k === '$ref') { const id = String(v).split('/').pop()!; if (!top.includes(id) && !parts.has(id) && schemas[id]?.properties) { parts.add(id); visit(schemas[id]); } } else visit(v); } };
    top.forEach((id) => visit(schemas[id]));
    return [...top, ...[...parts].sort()].map((id) => `**${id}**${schemas[id]?.description ? `. ${String(schemas[id]!.description)}` : ''}\n\n\`\`\`\n${shape(id)}\n\`\`\``).join('\n\n');
  },
  consents: () => ['| Yes | Covers | Asked | Release |', '|---|---|---|---|', ...Object.entries(C.CONSENTS).map(([k, c]) => `| \`${k}\` | ${c.covers} | ${c.when} | ${c.release} |`)].join('\n'),
  settings: () => ['| Key | Values | Default | Kept | Release |', '|---|---|---|---|---|', ...(Object.entries(C.SETTINGS) as [string, C.SettingDef][]).map(([k, d]) => `| \`${k}\` | ${d.type === 'bool' ? 'on, off' : d.type === 'choice' ? d.options.join(', ') : `${d.min} to ${d.max} ${d.unit}, step ${d.step}`} | ${d.defaultFor ? Object.entries(d.defaultFor).map(([s, v]) => `${s}: ${v === true ? 'on' : v === false ? 'off' : v}`).join(', ') : d.default === true ? 'on' : d.default === false ? 'off' : d.default} | ${{ person: 'backed up', phone: 'this phone', sport: 'per sport' }[d.scope]} | ${d.release} |`)].join('\n'),
  'phone-r1': () => tableDocs(phone, PHONE_TABLES, false, isR1),
  'phone-later': () => tableDocs(phone, PHONE_TABLES, false, (n) => !isR1(n)),
  'server-r1': () => tableDocs(server, SERVER_TABLES, true, isR1),
  'server-later': () => tableDocs(server, SERVER_TABLES, true, (n) => !isR1(n)),
  'endpoints-r1': () => endpointDocs(isR1),
  'endpoints-later': () => endpointDocs((e) => !isR1(e)),
  errors: () => ['| Code | Status | Means |', '|---|---|---|', ...Object.entries(C.ERRORS).map(([k, e]) => `| \`${k}\` | ${e.status} | ${e.means} |`)].join('\n'),
  'coach-events': () => eventTable('CoachEvent'),
  'photo-events': () => eventTable('PhotoEvent'),
  'coach-tools': () => ['| Tool | Sort | Reads or changes | Turned off by |', '|---|---|---|---|', ...(Object.entries(C.COACH_TOOLS) as [string, C.CoachTool][]).map(([k, t]) => `| \`${k}\` | ${t.effect} | ${t.kinds.join(', ')} | ${t.always ? 'never off' : t.area ? `may.${t.area}` : t.needs.map((x) => `see.${x}`).join(', ')} |`)].join('\n'),
  decisions: () => ['| Decision | Why | If unsure or down | Release |', '|---|---|---|---|', ...(Object.entries(C.DECISIONS) as [string, C.Decision][]).map(([k, d]) => `| \`${k}\` | ${d.why} | ${d.fallbackSays} | ${d.release} |`)].join('\n'),
  payloads: () => ['DeviceCreated', 'AppleSignIn', 'SignedIn', 'Me', 'PlanOffer', 'Counts', 'ConsentPut', 'Consent', 'AccountDelete', 'PushRequest', 'Change', 'PushResponse', 'PullResponse', 'FoodHits', 'FoodItem', 'Nutrients', 'PhotoRequest', 'ExerciseMatchRequest', 'ExerciseMatches', 'CoachTurn', 'CoachResults', 'ApiError'].map((id) => `**${id}**${schemas[id]?.description ? `. ${String(schemas[id]!.description)}` : ''}\n\n\`\`\`\n${shape(id)}\n\`\`\``).join('\n\n'),
};
function endpointDocs(keep: (e: C.Endpoint) => boolean): string {
  const who = { none: 'anyone', device: 'any phone', person: 'signed in', hook: 'RevenueCat' };
  const name = (s: z.ZodType | undefined) => (s ? ((z.globalRegistry.get(s) as { id?: string } | undefined)?.id ?? 'list') : null);
  return (Object.entries(C.ENDPOINTS) as [string, C.Endpoint][])
    .filter(([, e]) => keep(e))
    .map(([k, e]) => {
      const gives = e.ok.stream ? `stream of ${name(e.ok.stream)}` : (name(e.ok.body) ?? 'nothing');
      const line = [`Who: ${who[e.auth]}`, e.consent ? `needs the \`${e.consent}\` yes` : null, e.paid ? 'paid, after the free taste' : null, `${e.perMinute.limit} a minute per ${e.perMinute.by}`, e.maxKb ? `up to ${e.maxKb >= 1024 ? `${e.maxKb / 1024} MB` : `${e.maxKb} KB`}` : null, isR1(e) ? null : e.release].filter(Boolean).join(' · ');
      return `#### \`${k}\`\n\n${e.summary}.${'inUse' in e && e.inUse ? ' *Used by the installed app.*' : ''}\n\n- ${line}\n- ${[e.query ? `Query: ${Object.keys(e.query.shape).map((q) => `\`${q}\``).join(', ')}` : null, e.body ? `Send: ${name(e.body)}` : null, `Get: ${e.ok.status} ${gives}`].filter(Boolean).join('. ')}\n- Errors: ${e.errors.length ? e.errors.map((x) => `\`${x}\``).join(', ') : 'only the common ones'}\n- Sent twice: ${e.twice.charAt(0).toLowerCase()}${e.twice.slice(1)}`;
    })
    .join('\n\n');
}

// ---------- write or compare ----------
let stale = 0;
function settle(file: string, next: string) {
  const at = path.join(DOCS, file);
  const now = fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : '';
  if (now === next) return;
  if (write) fs.writeFileSync(at, next);
  else { stale++; console.error(`${file} is out of date. Run: npm run docs`); }
}
settle('openapi.yaml', openapi());
for (const file of ['SCHEMA.md', 'API_SPEC.md']) {
  const at = path.join(DOCS, file);
  if (!fs.existsSync(at)) continue;
  const text = fs.readFileSync(at, 'utf8').replace(/<!-- made:([\w-]+) -->[\s\S]*?<!-- \/made -->/g, (_, name: string) => {
    const make = blocks[name];
    if (!make) throw new Error(`${file}: no block called ${name}`);
    return `<!-- made:${name} -->\n${make()}\n<!-- /made -->`;
  });
  settle(file, text);
}
if (!stale) console.log(write ? 'written' : 'openapi.yaml, SCHEMA.md and API_SPEC.md match the contracts');
process.exit(stale ? 1 : 0);
