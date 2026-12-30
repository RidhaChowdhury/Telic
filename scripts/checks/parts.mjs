#!/usr/bin/env node
/**
 * Which flows run on which Mac. The list is .maestro/parts.json, so a new flow does not mean changing the workflow.
 *   node scripts/checks/parts.mjs    checks the list and prints it as the walk's matrix
 *
 * In "workout", wk2-lockscreen stays last: after its lock presses iOS can report no app in front.
 * "history" is the Mac that must prove Apple Health; the others only have to get past it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** GitHub gives a free account 5 Macs at once. */
const MACS = 5;

export const readParts = (root = '.') => JSON.parse(readFileSync(join(root, '.maestro/parts.json'), 'utf8')).parts;

/** Parts that have something to run. A part without a flow yet would only cost a Mac. */
export const active = (parts) => parts.filter((p) => p.flows.length > 0);

/** Every flow file that must be on a Mac, as it is written in parts.json. */
export function flowFiles(root = '.') {
  const dir = join(root, '.maestro');
  const accept = join(dir, 'accept');
  const inside = existsSync(accept) ? readdirSync(accept, { recursive: true }).map((f) => `accept/${String(f).replace(/\\/g, '/')}`) : [];
  return [...readdirSync(dir).filter((f) => /^wk.*\.yml$/.test(f)), ...inside.filter((f) => f.endsWith('.yml') && !f.includes('/sub/'))].map((f) => f.slice(0, -'.yml'.length));
}

export function problems(parts, files) {
  const out = [];
  const listed = parts.flatMap((p) => p.flows);
  for (const f of files) if (!listed.includes(f)) out.push(`${f} is on no Mac. Add it to .maestro/parts.json.`);
  for (const f of new Set(listed)) {
    if (!files.includes(f)) out.push(`.maestro/parts.json names ${f}, which does not exist.`);
    if (listed.filter((x) => x === f).length > 1) out.push(`${f} is listed twice.`);
    if (!/^[\w./-]+$/.test(f)) out.push(`${f}: a flow's name may hold letters, digits, dots, dashes and slashes.`);
  }
  if (new Set(parts.map((p) => p.part)).size !== parts.length) out.push('Two parts have the same name.');
  for (const p of parts) if (!/^\w+$/.test(p.part)) out.push(`${p.part}: a part's name is one word.`);
  if (active(parts).length > MACS) out.push(`${active(parts).length} parts, and only ${MACS} Macs.`);
  return out;
}

export const matrix = (parts) => ({ include: active(parts).map((p) => ({ ...p, flows: p.flows.join(' ') })) });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const parts = readParts();
  const bad = problems(parts, flowFiles());
  if (bad.length) {
    for (const b of bad) console.error(`::error::${b}`);
    process.exit(1);
  }
  console.log(JSON.stringify(matrix(parts)));
}
