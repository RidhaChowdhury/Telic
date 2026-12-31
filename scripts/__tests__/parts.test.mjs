/** The two walks: what each Mac runs, and that the lean one never passes for the full one. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { flowFiles, iphoneOnlyProblems, leanParts, leanProblems, matrix, readLean, readParts } from '../checks/parts.mjs';
import { readIphoneOnly, stepsOf } from '../flows/iphone-only.mjs';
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
  assert.deepEqual(iphoneOnlyProblems(readIphoneOnly(root), lean, root), []);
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

test('what the browser leaves out has to be played by the lean walk, whole flows and steps apart', () => {
  const problems = (flows, steps = []) => iphoneOnlyProblems({ flows, steps }, lean, root).join('\n');
  assert.equal(iphoneOnlyProblems(null, lean, root).length, 0);
  assert.equal(problems([{ flow: 'smoke' }, { flow: 'offline/1-log' }, { flow: 'wk1-import' }]), '');
  assert.match(problems([{ flow: 'wk8-settings' }]), /wk8-settings is played by neither run/);
  assert.equal(problems([], [{ file: 'sub/finish.yml' }]), '');
  // A step file that no flow of the lean walk runs.
  const played = [...lean.always, ...lean.parts.flatMap((p) => p.flows)];
  const unused = readdirSync(join(root, '.maestro/sub'))
    .map((f) => `sub/${f}`)
    .find((file) => played.every((f) => !stepsOf(root, f.flow).has(file)));
  assert.match(problems([], [{ file: unused ?? 'sub/no-such.yml' }]), /no flow of the lean walk runs that file/);
});

/** The step that lists each walk's Macs, run as GitHub would run it. */
function listMacs({ walk, phone }) {
  const step = workflow.jobs.js.steps.find((s) => s.id === 'parts');
  // The two values come from what was chosen, and from nothing else.
  assert.deepEqual(step.env, { WALK: "${{ inputs.walk || 'full' }}", PHONE: '${{ inputs.phone }}' });
  const dir = mkdtempSync(join(tmpdir(), 'parts-'));
  try {
    const out = join(dir, 'out');
    writeFileSync(out, '');
    const env = { ...process.env, WALK: walk || 'full', PHONE: String(phone ?? ''), GITHUB_OUTPUT: out };
    const r = spawnSync('bash', ['-e', '-c', step.run], { cwd: root, env, encoding: 'utf8' });
    const line = /^matrix=(.*)$/m.exec(readFileSync(out, 'utf8'))?.[1];
    return { status: r.status, matrix: line && JSON.parse(line) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the full walk plays the full list, and a lean walk never builds for the phone', () => {
  const full = matrix(readParts(root));
  // A push and a pull request choose nothing.
  for (const chosen of [{}, { walk: 'full' }, { walk: 'full', phone: true }])
    assert.deepEqual(listMacs(chosen), { status: 0, matrix: full }, JSON.stringify(chosen));
  assert.deepEqual(listMacs({ walk: 'lean', phone: false }), { status: 0, matrix: matrix(leanParts(lean)) });
  assert.deepEqual(listMacs({ walk: 'lean', phone: true }), { status: 1, matrix: undefined });
});

test('the full walk waits for Apple Health as long as it did, and only the lean walk waits less', () => {
  assert.equal(workflow.jobs.walk.env.HEALTH_WAIT, "${{ inputs.walk == 'lean' && '600' || '900' }}");
  const waits = workflow.jobs.walk.steps.flatMap((s) => [...(s.run ?? '').matchAll(/health-ready\.sh .*? (\S+)$/gm)]);
  // The first boot, and the one try after an erased simulator.
  assert.deepEqual(
    waits.map((m) => m[1]),
    ['"$HEALTH_WAIT"', '600'],
  );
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
