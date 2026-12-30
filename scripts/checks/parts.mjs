#!/usr/bin/env node
/**
 * Which flows run on which Mac. The list is .maestro/parts.json, so a new flow does not mean changing the workflow.
 *   node scripts/checks/parts.mjs         checks the lists and prints the full walk's matrix
 *   node scripts/checks/parts.mjs lean    the same checks, and prints the lean walk's matrix
 *
 * In "workout", wk2-lockscreen stays last: after its lock presses iOS can report no app in front.
 * "history" is the Mac that must prove Apple Health; the others only have to get past it.
 *
 * The lean walk (scripts/ci/lean-walk.json) is what a browser cannot show. It never counts as the full walk:
 * ios-smoke.yml names its jobs apart, so scripts/release/github.mjs does not see them.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** GitHub gives a free account 5 Macs at once. */
const MACS = 5;

export const readParts = (root = '.') => JSON.parse(readFileSync(join(root, '.maestro/parts.json'), 'utf8')).parts;

/** Parts that have something to run. A part without a flow yet would only cost a Mac. */
export const active = (parts) => parts.filter((p) => p.flows.length > 0);

/** Run by a step of their own in ios-smoke.yml, not through the list. */
const OWN_STEP = ['smoke.yml', 'offline/1-log.yml', 'offline/2-backup.yml'];

/** Every flow file that must be on a Mac, as it is written in parts.json. One in a wrong place is named with its ending. */
export function flowFiles(root = '.') {
  const all = readdirSync(join(root, '.maestro'), { recursive: true }).map((f) => String(f).replace(/\\/g, '/'));
  // A folder called sub holds steps that other flows use.
  return all.filter((f) => /\.ya?ml$/.test(f) && !OWN_STEP.includes(f) && !/(^|\/)sub\//.test(f)).map((f) => f.replace(/\.yml$/, '')).sort();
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
  for (const p of parts) if (p.health && !['required', 'optional'].includes(p.health)) out.push(`${p.part}: health is required or optional, not ${p.health}.`);
  if (!active(parts).some((p) => p.health === 'required')) out.push('No Mac has to prove Apple Health ("health": "required").');
  if (!active(parts).some((p) => p.offline === true)) out.push('No Mac logs with the server switched off ("offline": true).');
  if (active(parts).length > MACS) out.push(`${active(parts).length} parts, and only ${MACS} Macs.`);
  return out;
}

export const matrix = (parts) => ({ include: active(parts).map((p) => ({ ...p, flows: p.flows.join(' ') })) });

/** The lean walk is one Mac or two. */
const LEAN_MACS = 2;

export const readLean = (root = '.') => JSON.parse(readFileSync(join(root, 'scripts/ci/lean-walk.json'), 'utf8'));

/** The lean list in the shape of parts.json, for the same matrix. */
export const leanParts = (lean) => lean.parts.map((p) => ({ ...p, flows: p.flows.map((f) => f.flow) }));

const bare = (flow) => flow.replace(/^(\.maestro\/)?/, '').replace(/\.yml$/, '');
const OWN = OWN_STEP.map(bare);

export function leanProblems(lean, files) {
  const out = [];
  const parts = leanParts(lean);
  const always = lean.always.map((f) => f.flow);
  const listed = parts.flatMap((p) => p.flows);
  for (const f of [...lean.always, ...lean.parts.flatMap((p) => p.flows)]) if (!f.why?.trim()) out.push(`${f.flow}: the lean list gives no reason for it.`);
  for (const f of OWN) if (!always.includes(f)) out.push(`The lean walk runs ${f} in a step of its own, so "always" has to name it.`);
  for (const f of always) if (!OWN.includes(f)) out.push(`${f} has no step of its own in ios-smoke.yml. Put it on a Mac, under "parts".`);
  for (const f of new Set(listed)) {
    if (!files.includes(f)) out.push(`scripts/ci/lean-walk.json names ${f}, which does not exist.`);
    if (listed.filter((x) => x === f).length > 1) out.push(`${f} is listed twice in the lean walk.`);
    if (!/^[\w./-]+$/.test(f)) out.push(`${f}: a flow's name may hold letters, digits, dots, dashes and slashes.`);
  }
  if (new Set(parts.map((p) => p.part)).size !== parts.length) out.push('Two lean parts have the same name.');
  for (const p of parts) {
    if (!/^\w+$/.test(p.part)) out.push(`${p.part}: a part's name is one word.`);
    if (!p.flows.length) out.push(`${p.part}: a lean Mac with no flow.`);
    if (p.health && !['required', 'optional'].includes(p.health)) out.push(`${p.part}: health is required or optional, not ${p.health}.`);
    const lock = p.flows.indexOf('wk2-lockscreen');
    // The offline steps come after the list, so the lock presses may not be on that Mac either.
    if (lock >= 0 && (lock !== p.flows.length - 1 || p.offline)) out.push(`${p.part}: nothing may run after wk2-lockscreen.`);
  }
  if (!parts.some((p) => p.health === 'required')) out.push('No lean Mac has to prove Apple Health.');
  if (!parts.some((p) => p.offline === true)) out.push('No lean Mac logs with the server switched off.');
  if (parts.length > LEAN_MACS) out.push(`${parts.length} lean parts, and the lean walk has ${LEAN_MACS} Macs at most.`);
  return out;
}

const IPHONE_ONLY = 'scripts/flows/iphone-only.json';

/** The flows the browser run leaves out, or null when there is no such list yet. */
export const readIphoneOnly = (root = '.') => (existsSync(join(root, IPHONE_ONLY)) ? JSON.parse(readFileSync(join(root, IPHONE_ONLY), 'utf8')) : null);

/** A flow the browser does not play has to be in the lean walk, or nothing short of a full walk plays it. */
export function iphoneOnlyProblems(list, lean, files) {
  if (list === null) return [];
  if (!Array.isArray(list)) return [`${IPHONE_ONLY} is not a list of { flow, reason }, so it cannot be checked.`];
  const played = [...lean.always, ...lean.parts.flatMap((p) => p.flows)].map((f) => f.flow);
  const out = [];
  for (const entry of list) {
    if (typeof entry?.flow !== 'string') {
      out.push(`${IPHONE_ONLY} has an entry without a flow.`);
      continue;
    }
    const f = bare(entry.flow);
    if (!files.includes(f) && !OWN.includes(f)) out.push(`${IPHONE_ONLY} names ${entry.flow}, which does not exist.`);
    else if (!played.includes(f)) out.push(`${f} is played by neither run: the browser leaves it out, and scripts/ci/lean-walk.json does not name it.`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const which = process.argv[2] ?? 'full';
  const parts = readParts();
  const files = flowFiles();
  const lean = readLean();
  const bad = [...problems(parts, files), ...leanProblems(lean, files), ...iphoneOnlyProblems(readIphoneOnly(), lean, files)];
  if (!['full', 'lean'].includes(which)) bad.push(`A walk is full or lean, not ${which}.`);
  if (bad.length) {
    for (const b of bad) console.error(`::error::${b}`);
    process.exit(1);
  }
  console.log(JSON.stringify(matrix(which === 'lean' ? leanParts(lean) : parts)));
}
