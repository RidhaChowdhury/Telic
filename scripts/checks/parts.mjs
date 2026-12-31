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
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { arrived, IPHONE_ONLY, readIphoneOnly, stepsOf } from '../flows/iphone-only.mjs';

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

const LEAN = 'scripts/ci/lean-walk.json';

export function readLean(root = '.') {
  const lean = JSON.parse(readFileSync(join(root, LEAN), 'utf8'));
  return { ...lean, parts: lean.parts.map((p) => ({ ...p, flows: arrived(p.flows, root, LEAN) })) };
}

/** The lean list in the shape of parts.json, for the same matrix. */
export const leanParts = (lean) => lean.parts.map((p) => ({ ...p, flows: p.flows.map((f) => f.flow) }));

const OWN = OWN_STEP.map((f) => f.replace(/\.yml$/, ''));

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

/**
 * What the browser does not play has to be in the lean walk, or nothing short of a full walk plays it: a whole flow by
 * its name, a left-out step through a flow that runs its file. The shape and the names are checked where it is read.
 */
export function iphoneOnlyProblems(list, lean, root = '.') {
  if (list === null) return [];
  const played = [...lean.always, ...lean.parts.flatMap((p) => p.flows)].map((f) => f.flow);
  const reached = new Set(played.flatMap((f) => [...stepsOf(root, f)]));
  const out = [];
  for (const { flow } of list.flows)
    if (!played.includes(flow))
      out.push(`${flow} is played by neither run: the browser leaves it out, and scripts/ci/lean-walk.json does not name it.`);
  for (const { file } of list.steps)
    if (!reached.has(file))
      out.push(`${IPHONE_ONLY} leaves out a step of ${file}, and no flow of the lean walk runs that file.`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const which = process.argv[2] ?? 'full';
  const parts = readParts();
  const files = flowFiles();
  const lean = readLean();
  const bad = [...problems(parts, files), ...leanProblems(lean, files)];
  try {
    // A flow the lean list names and nobody has is said above, and cannot be read here.
    if (!bad.length) bad.push(...iphoneOnlyProblems(readIphoneOnly(), lean));
  } catch (error) {
    bad.push(error.message);
  }
  if (!['full', 'lean'].includes(which)) bad.push(`A walk is full or lean, not ${which}.`);
  if (bad.length) {
    for (const b of bad) console.error(`::error::${b}`);
    process.exit(1);
  }
  console.log(JSON.stringify(matrix(which === 'lean' ? leanParts(lean) : parts)));
}
