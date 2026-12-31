/** One flow on one web phone: it passes, or it says where and why. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { phone } from './app.mjs';
import { beside } from './beside.mjs';
import { player } from './engine.mjs';
import { load } from './load.mjs';
import { describe } from './match.mjs';

/**
 * @param state what the phone keeps from the flow before, and `state` of the result what it keeps after this one
 * @param dir where a failure leaves its picture and steps
 * @param settings what the phone is set to, and `settings` of the result the same afterwards
 * @param scripts the files beside the flow to run: { before, after }, as scripts/ci/flow.sh does on the walk
 */
export async function play({ browser, origin, state, settings, file, dir, skip, scripts = {} }) {
  const log = [];
  let device = null;
  let runner = null;
  let failure = null;
  let after = state;
  let set = settings;
  const script = async (path, stored) => {
    if (!path) return stored;
    const left = await beside(path, { stored, settings: set, origin });
    set = left.settings;
    return left.stored;
  };
  const failed = (reason, where = relative('.', file)) => ({ where, reason, also: device?.faults ?? [] });
  try {
    const flow = load(file, skip);
    after = await script(scripts.before, state);
    device = await phone({ browser, origin, state: after, settings: set });
    runner = player({
      app: device,
      appId: flow.appId,
      env: { HEALTH: 'optional' },
      shots: join(dir, 'shots'),
      log: (l) => log.push(l),
    });
    await runner.play(flow);
    if (device.faults.length) throw new Error(device.faults[0]);
  } catch (error) {
    mkdirSync(dir, { recursive: true });
    failure = failed(error.message, error.at && `${relative('.', error.at.file)}:${error.at.line}`);
    const page = runner?.page();
    if (page) {
      await page
        .screenshot({ path: join(dir, 'failure.png') })
        .then(() => (failure.picture = join(dir, 'failure.png')))
        .catch(() => {});
      const nodes = await runner.look().catch(() => []);
      const seen = nodes
        .filter((n) => n.shown >= 0.1)
        .map((n) => describe({ id: n.id ?? undefined, text: n.texts[0] ?? (n.holds || undefined) }));
      writeFileSync(join(dir, 'on-screen.txt'), `${seen.join('\n')}\n`);
    }
  }
  if (device) {
    // As on the walk, the next flow gets whatever this one left, passed or not. A crashed browser left nothing.
    if (!/Target crashed|Page crashed|has been closed/i.test(failure?.reason)) after = await device.stored().catch(() => after);
    await device.end().catch(() => {});
    // What was sent after the last step, up to the app being closed, fails the flow too.
    if (!failure && device.faults.length) failure = failed(device.faults[0]);
    // As on the walk, it looks at what a flow that passed has left.
    if (!failure)
      await script(scripts.after, after).then(
        (stored) => (after = stored),
        (error) => (failure = failed(error.message)),
      );
  }
  if (failure) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'steps.log'), `${log.join('\n')}\n`);
  }
  return {
    ok: !failure,
    ...(failure && { failure }),
    skipped: runner?.skipped ?? [],
    warned: runner?.warned ?? [],
    state: after,
    settings: set,
  };
}
