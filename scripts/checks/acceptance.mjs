#!/usr/bin/env node
/**
 * A task may only be called done when every acceptance id it covers has a test that names it, like
 * it('[FOOD-003] ...') in tests/acceptance or "# [FOOD-003]" in a flow that .maestro/parts.json puts on a Mac. Ids that need a real iPhone, a
 * picture or the owner (their "check" in docs/acceptance.json) are listed instead, so nobody claims them.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rootOf } from '../../.claude/hooks/context.mjs';
import { active, readParts } from './parts.mjs';

/** @param {{path:string,text:string}[]} files */
export function testedIds(files) {
  const ids = new Set();
  for (const { text } of files)
    for (const line of text.split('\n')) {
      if (/\b(it|test|describe)\.(skip|todo)\b|\bx(it|describe)\(/.test(line)) continue;
      for (const [, id] of line.matchAll(/\[([A-Z][A-Z0-9]{0,9}-\d{1,3}[a-z]?)\]/g)) ids.add(id);
    }
  return ids;
}

export function missing(tasks, tested, byHand) {
  return tasks.filter((t) => t.status === 'done').flatMap((t) => t.accept.filter((a) => !tested.has(a) && !byHand.has(a)).map((a) => `${t.id} is done, but no test names [${a}]`));
}

function read(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => ({ path: join(f.parentPath, f.name), text: readFileSync(join(f.parentPath, f.name), 'utf8') }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = rootOf(process.cwd());
  const { tasks } = JSON.parse(readFileSync(join(root, 'docs/tasks.json'), 'utf8'));
  const flows = active(readParts(root)).flatMap((p) => p.flows).map((f) => join(root, '.maestro', `${f}.yml`)).filter((f) => existsSync(f));
  const tested = testedIds([...read(join(root, 'tests/acceptance')), ...flows.map((path) => ({ path, text: readFileSync(path, 'utf8') }))]);
  const criteria = JSON.parse(readFileSync(join(root, 'docs/acceptance.json'), 'utf8')).criteria;
  const byHand = new Set(criteria.filter((c) => ['device', 'visual', 'owner'].includes(c.check)).map((c) => c.id));
  const out = missing(tasks, tested, byHand);
  for (const m of out) console.error(m);
  const open = tasks.filter((t) => t.status === 'done').flatMap((t) => t.accept.filter((a) => byHand.has(a) && !tested.has(a)));
  console.log(`${tested.size} acceptance ids have a test.${open.length ? ` Finished, but still to be seen by a person: ${open.join(', ')}` : ''}`);
  process.exit(out.length ? 1 : 0);
}
