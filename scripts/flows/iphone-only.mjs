/**
 * What the browser run leaves to an iPhone: scripts/flows/iphone-only.json. The runner and the walk's check
 * (scripts/checks/parts.mjs) both read it here, so they cannot disagree about its shape.
 *   flows: [{ flow, reason }]             whole flows, named as in .maestro/parts.json
 *   steps: [{ file, looksFor?, reason }]  a step file under .maestro/sub, or its one scrollUntilVisible for those words
 * A flow that a coming task brings may be listed before it is there, with `awaits` naming the task. From the day the
 * file is there the entry counts as any other, and once the task has passed without it the check fails.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { parseAllDocuments } from 'yaml';

export const IPHONE_ONLY = 'scripts/flows/iphone-only.json';

const said = (v) => typeof v === 'string' && v.trim() !== '';

/** The entries that count now: without those whose flow comes with a task that has not passed yet. */
export function arrived(entries, root, where) {
  let tasks;
  return entries.filter((e) => {
    if (e?.awaits === undefined || existsSync(join(root, '.maestro', `${e.flow}.yml`))) return true;
    tasks ??= JSON.parse(readFileSync(join(root, 'docs/tasks.json'), 'utf8')).tasks;
    const task = tasks.find((t) => t.id === e.awaits);
    if (!task) throw new Error(`${where} says ${e.flow} comes with ${e.awaits}, and there is no such task.`);
    if (['passed', 'done'].includes(task.status))
      throw new Error(`${where} says ${e.flow} comes with ${e.awaits}, which has passed without it.`);
    return false;
  });
}

/** Null when there is no list. Throws when it is not the shape above, or names what is not there. */
export function readIphoneOnly(root = '.') {
  if (!existsSync(join(root, IPHONE_ONLY))) return null;
  const list = JSON.parse(readFileSync(join(root, IPHONE_ONLY), 'utf8'));
  const bad = (why) => {
    throw new Error(`${IPHONE_ONLY} ${why}`);
  };
  if (!Array.isArray(list?.flows) || !Array.isArray(list?.steps)) bad('needs a list "flows" and a list "steps".');
  list.flows = arrived(list.flows, root, IPHONE_ONLY);
  for (const [entries, key, also] of [
    [list.flows, 'flow', ['awaits']],
    [list.steps, 'file', ['looksFor']],
  ])
    for (const e of entries) {
      if (!said(e?.[key])) bad(`has an entry without a ${key}.`);
      if (!said(e.reason)) bad(`gives no reason for ${e[key]}.`);
      for (const k of Object.keys(e)) if (![key, 'reason', ...also].includes(k)) bad(`does not know "${k}" for ${e[key]}.`);
      const file = join(root, '.maestro', key === 'flow' ? `${e.flow}.yml` : e.file);
      if (!existsSync(file)) bad(`names ${e[key]}, which does not exist.`);
      if (e.looksFor !== undefined && !(said(e.looksFor) && readFileSync(file, 'utf8').includes(e.looksFor)))
        bad(`leaves out a step of ${e.file} that looks for "${e.looksFor}", which is not there.`);
    }
  return list;
}

/** Every step file a flow runs, through other step files too, as written under .maestro. */
export function stepsOf(root, flow) {
  const found = new Set();
  const read = (file) => {
    const look = (value) => {
      if (Array.isArray(value)) return value.forEach(look);
      if (!value || typeof value !== 'object') return;
      const run = value.runFlow;
      const target = typeof run === 'string' ? run : run?.file;
      if (typeof target === 'string') {
        const step = posix.join(dirname(file).replace(/\\/g, '/'), target);
        if (!found.has(step) && existsSync(join(root, '.maestro', step))) {
          found.add(step);
          read(step);
        }
      }
      Object.values(value).forEach(look);
    };
    for (const doc of parseAllDocuments(readFileSync(join(root, '.maestro', file), 'utf8'))) look(doc.toJS());
  };
  read(`${flow}.yml`);
  return found;
}
