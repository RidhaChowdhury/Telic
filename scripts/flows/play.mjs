/** One flow on one web phone: it passes, or it says where and why. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { phone } from './app.mjs';
import { player } from './engine.mjs';
import { load } from './load.mjs';
import { describe } from './match.mjs';

/**
 * @param state what the phone keeps from the flow before, and `state` of the result what it keeps after this one
 * @param dir where a failure leaves its picture and steps
 * @param refuse a reason this flow cannot be played at all
 */
export async function play({ browser, origin, state, file, dir, skip, refuse }) {
  const log = [];
  let device = null;
  let runner = null;
  let failure = null;
  let after = state;
  const failed = (reason, where = relative('.', file)) => ({ where, reason, also: device?.faults ?? [] });
  try {
    if (refuse) throw new Error(refuse);
    const flow = load(file, skip);
    device = await phone({ browser, origin, state });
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
    if (!/Target crashed|Page crashed|has been closed/i.test(failure?.reason)) after = await device.stored().catch(() => state);
    await device.end().catch(() => {});
    // What was sent after the last step, up to the app being closed, fails the flow too.
    if (!failure && device.faults.length) failure = failed(device.faults[0]);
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
  };
}
