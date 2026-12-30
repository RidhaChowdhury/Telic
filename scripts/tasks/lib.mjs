/** Reads and checks docs/tasks.json, the one list of what is built, in what order, by whom. */
import { overlap } from './globs.mjs';

/** Enough of JSON Schema to check docs/tasks.schema.json without a package. */
export function schemaErrors(schema, value, at = '', root = schema) {
  if (schema.$ref) return schemaErrors(schema.$ref.split('/').slice(1).reduce((s, k) => s[k], root), value, at, root);
  const kind = Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : value === null ? 'null' : typeof value;
  const here = at || 'tasks.json';
  if (schema.type && schema.type !== kind && !(schema.type === 'number' && kind === 'integer')) return [`${here}: should be ${schema.type}, is ${kind}`];
  const out = [];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${here}: "${value}" is not one of ${schema.enum.join(', ')}`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${here}: "${value}" does not match ${schema.pattern}`);
  if (schema.minLength && value.length < schema.minLength) out.push(`${here}: is too short`);
  if (kind === 'array') {
    if (schema.minItems && value.length < schema.minItems) out.push(`${here}: needs at least ${schema.minItems}`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) out.push(`${here}: has the same item twice`);
    value.forEach((v, i) => out.push(...schemaErrors(schema.items ?? {}, v, `${at}[${v?.id ?? i}]`, root)));
  }
  if (kind === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${here}: ${k} is missing`);
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) out.push(...schemaErrors(schema.properties[k], v, at ? `${at}.${k}` : k, root));
      else if (schema.additionalProperties === false) out.push(`${here}: ${k} is not a known field`);
    }
  }
  return out;
}

/** passed: every check and the review passed on its branch, and it waits to land. Others may build on it already. */
export const settled = (t) => t?.status === 'done' || t?.status === 'passed';

const RELEASES = ['R1', 'R1.1', 'R1.2', 'LATER', 'HELD'];

/** Acceptance ids and the release each ships in, from docs/acceptance.json, which docs/PRD.md repeats for people. */
export const releases = (acceptance) => new Map(acceptance.criteria.map((c) => [c.id, c.release]));

/** Every task that must be done before this one, near or far. */
export function ancestors(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map();
  const walk = (id, trail) => {
    if (memo.has(id)) return memo.get(id);
    const set = new Set();
    for (const d of byId.get(id)?.deps ?? []) {
      if (trail.includes(d)) continue;
      set.add(d);
      for (const a of walk(d, [...trail, d])) set.add(a);
    }
    memo.set(id, set);
    return set;
  };
  for (const t of tasks) walk(t.id, [t.id]);
  return memo;
}

export function findCycle(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'open') return [...trail.slice(trail.indexOf(id)), id];
    state.set(id, 'open');
    for (const d of byId.get(id)?.deps ?? []) {
      const found = byId.has(d) && visit(d, [...trail, id]);
      if (found) return found;
    }
    state.set(id, 'done');
    return null;
  };
  for (const t of tasks) {
    const found = visit(t.id, []);
    if (found) return found;
  }
  return null;
}

/**
 * @param {{ tasks: any[] }} plan
 * @param {{ schema: object, prd: Map<string,string>|null, allowPending?: boolean }} opts
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function checkPlan(plan, { schema, prd, allowPending = false }) {
  const errors = schemaErrors(schema, plan);
  const warnings = [];
  if (errors.length) return { errors, warnings };
  const { tasks } = plan;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (byId.size !== tasks.length) errors.push('Two tasks have the same id.');

  for (const t of tasks)
    for (const d of t.deps) {
      const dep = byId.get(d);
      if (!dep) errors.push(`${t.id} depends on ${d}, which does not exist.`);
      else {
        if (RELEASES.indexOf(dep.release) > RELEASES.indexOf(t.release)) errors.push(`${t.id} (${t.release}) depends on ${d}, which ships later (${dep.release}).`);
        if (t.status === 'done' && dep.status !== 'done') errors.push(`${t.id} is done, but ${d} is not done.`);
        if (['doing', 'passed'].includes(t.status) && !settled(dep)) errors.push(`${t.id} is ${t.status}, but ${d} has not passed.`);
      }
    }
  const cycle = findCycle(tasks);
  if (cycle) {
    errors.push(`These tasks wait for each other: ${cycle.join(' -> ')}.`);
    return { errors, warnings };
  }

  // Two tasks that could run at the same time may not own the same file.
  const before = ancestors(tasks);
  const open = tasks.filter((t) => t.status !== 'done');
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) {
      const [a, b] = [open[i], open[j]];
      if (a.release !== b.release || before.get(a.id).has(b.id) || before.get(b.id).has(a.id)) continue;
      const hit = a.files.flatMap((x) => b.files.filter((y) => overlap(x, y)).map((y) => (x === y ? x : `${x} and ${y}`)))[0];
      if (hit) errors.push(`${a.id} and ${b.id} can run at the same time but both own ${hit}. Make one wait for the other, or split the files.`);
    }

  if (!prd?.size) (allowPending ? warnings : errors).push('docs/acceptance.json has no ids, so coverage cannot be checked.');
  else {
    const covered = new Map();
    for (const t of tasks)
      for (const a of t.accept) {
        if (!prd.has(a)) errors.push(`${t.id} names ${a}, which is not in docs/acceptance.json.`);
        covered.set(a, [...(covered.get(a) ?? []), t]);
      }
    for (const [id, release] of prd) {
      const by = covered.get(id);
      if (!by) (allowPending ? warnings : errors).push(`Nobody covers ${id} (${release}).`);
      else if (release === 'R1' && by.every((t) => t.release !== 'R1')) errors.push(`${id} is in R1, but only a later task covers it.`);
    }
  }
  for (const t of tasks) if (t.release === 'R1' && !t.accept.length && !t.why) (allowPending ? warnings : errors).push(`${t.id} covers no acceptance id and does not say why.`);
  return { errors, warnings };
}

/** Tasks that can start now, earliest step first, leaving out any that share files with work under way. */
export function ready(tasks) {
  const done = new Set(tasks.filter(settled).map((t) => t.id));
  const busy = tasks.filter((t) => t.status === 'doing');
  const clash = (a, b) => a.files.some((x) => b.files.some((y) => overlap(x, y)));
  return tasks.filter((t) => t.status === 'todo' && t.deps.every((d) => done.has(d)) && !busy.some((b) => clash(t, b)));
}

/** The table in IMPLEMENTATION_PLAN.md, made from the tasks so the two cannot differ. */
export function render(tasks, steps) {
  const cell = (s) => String(s).replace(/\|/g, '/');
  const line = (t) => {
    const flags = [t.owner && 'with the owner', t.needs?.length && `needs ${t.needs.join(', ')}`, t.cut && `cut ${t.cut}`].filter(Boolean).join('. ');
    return `| **${t.id}** ${t.status === 'todo' ? '' : t.status} | ${cell(t.title)}${flags ? `. _${cell(flags)}_` : ''} | ${t.deps.join(', ') || 'none'} | ${t.accept.length || ''} | ${t.model} |`;
  };
  return steps
    .map(({ step, title }) => {
      const rows = tasks.filter((t) => t.id.startsWith(`${step}-`));
      return rows.length ? `### ${title}\n\n| Id | Task | After | Checks | Model |\n|---|---|---|---|---|\n${rows.map(line).join('\n')}\n` : '';
    })
    .filter(Boolean)
    .join('\n');
}
