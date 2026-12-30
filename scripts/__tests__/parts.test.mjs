/** The two walks: what each Mac runs, and that the lean one never passes for the full one. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { flowFiles, iphoneOnlyProblems, leanParts, leanProblems, matrix, readIphoneOnly, readLean, readParts } from '../checks/parts.mjs';
import { walkParts, walkPassed } from '../release/github.mjs';
import { mayMerge, RELEASE_BRANCH } from '../release/rule.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const files = flowFiles(root);
const lean = readLean(root);
const text = readFileSync(join(root, '.github/workflows/ios-smoke.yml'), 'utf8');
const workflow = parse(text);

/** A job's name as GitHub makes it. Fails when the workflow names its jobs in a way this does not know. */
function jobName(walk, part) {
  assert.equal(workflow.jobs.walk.name, "${{ inputs.walk == 'lean' && 'lean walk' || 'walk' }} (${{ matrix.part }})");
  return `${walk === 'lean' ? 'lean walk' : 'walk'} (${part})`;
}
const job = (name, conclusion, completed_at) => ({ name, conclusion, completed_at });

test('the lean list is good, and so is what the browser leaves out', () => {
  assert.deepEqual(leanProblems(lean, files), []);
  assert.deepEqual(iphoneOnlyProblems(readIphoneOnly(root), lean, files), []);
});

test('a lean walk never counts as a full one', () => {
  const full = walkParts(readParts(root));
  const every = [...new Set([...full, ...lean.parts.map((p) => p.part)])];
  // Even a lean Mac that had the name of a full one would not be counted.
  const passed = every.map((p) => job(jobName('lean', p), 'success', '2'));
  assert.equal(walkPassed(passed, full), false);

  const good = full.map((p) => job(jobName('full', p), 'success', '1'));
  assert.equal(walkPassed(good, full), true);
  // It does not stand in for a part that failed, and does not undo one that passed.
  const one = [...good.slice(1), job(jobName('full', full[0]), 'failure', '1')];
  assert.equal(walkPassed([...one, ...passed], full), false);
  assert.equal(walkPassed([...good, ...every.map((p) => job(jobName('lean', p), 'failure', '3'))], full), true);

  // With the owner's yes to merge, a lean walk is still no walk.
  const now = new Date('2026-12-30T18:00:00-06:00');
  assert.equal(mayMerge(now, { TELIC_OWNER_YES: 'merge:2026-12-30' }).ok, true);
  assert.equal(walkPassed(passed, full), false);
  assert.equal(RELEASE_BRANCH, 'build/r1');
});

test('the full walk is what runs when nothing is chosen, and only it can lead to a phone build', () => {
  const { walk, phone } = workflow.on.workflow_dispatch.inputs;
  assert.equal(walk.default, 'full');
  assert.deepEqual(walk.options, ['full', 'lean']);
  assert.equal(phone.default, false);
  assert.match(workflow.jobs['phone-build'].if, /needs\.walk\.result == 'success' && inputs\.walk != 'lean' &&/);
  assert.match(workflow.concurrency.group, /inputs\.walk == 'lean' && '-lean'/);
});

test('each walk gets its own Macs from the check', () => {
  const run = (which) => spawnSync(process.execPath, ['scripts/checks/parts.mjs', ...which], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(run([]).stdout), matrix(readParts(root)));
  assert.deepEqual(JSON.parse(run(['full']).stdout), matrix(readParts(root)));
  assert.deepEqual(JSON.parse(run(['lean']).stdout), matrix(leanParts(lean)));
  assert.equal(run(['quick']).status, 1);
});

test('a lean list that would not prove what it says is refused', () => {
  const change = (f) => {
    const copy = structuredClone(lean);
    f(copy);
    return leanProblems(copy, files).join('\n');
  };
  assert.match(change((l) => (l.parts[0].flows[0].why = ' ')), /no reason/);
  assert.match(change((l) => l.always.pop()), /"always" has to name it/);
  assert.match(change((l) => (l.parts[0].flows[0].flow = 'wk9-gone')), /does not exist/);
  assert.match(change((l) => l.parts[0].flows.reverse()), /after wk2-lockscreen/);
  assert.match(change((l) => (l.parts[0].offline = true)), /after wk2-lockscreen/);
  assert.match(change((l) => delete l.parts[0].health), /Apple Health/);
  assert.match(change((l) => delete l.parts[1].offline), /switched off/);
  assert.match(change((l) => l.parts.push({ part: 'third', flows: [{ flow: 'wk8-settings', why: 'x' }] })), /2 Macs at most/);
});

test('a flow the browser leaves out has to be in the lean walk, as soon as that list exists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'iphone-only-'));
  try {
    assert.equal(readIphoneOnly(dir), null);
    assert.deepEqual(iphoneOnlyProblems(null, lean, files), []);
    mkdirSync(join(dir, 'scripts/flows'), { recursive: true });
    const given = [{ flow: 'wk8-settings', reason: 'x' }];
    writeFileSync(join(dir, 'scripts/flows/iphone-only.json'), JSON.stringify(given));
    assert.match(iphoneOnlyProblems(readIphoneOnly(dir), lean, files)[0], /wk8-settings is played by neither run/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const problems = (list) => iphoneOnlyProblems(list, lean, files);
  // Written with or without the folder and the ending, a flow is the same flow.
  assert.deepEqual(problems([{ flow: '.maestro/smoke.yml' }, { flow: 'offline/1-log' }, { flow: 'accept/water.yml' }]), []);
  assert.match(problems([{ flow: 'wk9-gone' }])[0], /does not exist/);
  assert.match(problems([{}])[0], /without a flow/);
  assert.match(problems({ flows: [] })[0], /cannot be checked/);
});

test('the workflow reads as YAML, and every script in it and beside it is bash', () => {
  const check = (script, what) => {
    const r = spawnSync('bash', ['-n'], { input: script, encoding: 'utf8' });
    assert.equal(r.status, 0, `${what}: ${r.stderr}`);
  };
  for (const [name, { steps }] of Object.entries(workflow.jobs))
    for (const s of steps) if (s.run) check(s.run.replace(/\$\{\{.*?\}\}/g, 'x'), `${name}: ${s.name ?? s.run}`);
  for (const f of ['assemble', 'bundle', 'empty-app', 'flow', 'health-ready', 'native-key', 'nothing-sent', 'same-server', 'say-yes'])
    check(readFileSync(join(root, `scripts/ci/${f}.sh`), 'utf8'), f);
});
