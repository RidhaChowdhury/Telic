/**
 * x.before.sh and x.after.sh beside a flow, for the web phone. They are the very scripts the simulator gets
 * (scripts/ci/flow.sh): they find the app's log as a database file, and `xcrun` and `curl` are the ones in bin/.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
/** Where the web app keeps the log (LEGACY_KEY in src/data/logPersistence.ts). */
export const LOG_KEY = 'telic.log.v1';
/** A script on the walk may wait for the day to turn. Here that is a failure that says so, not a hang. */
const LIMIT_MS = 120_000;

/** What the phone is set to. The scripts change it, and the browser follows. */
export const SETTINGS = { appearance: 'light', contrast: false, place: null, mayLocate: null };

const program = (file, args, { env, input } = {}) =>
  new Promise((done) => {
    const child = execFile(file, args, { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: LIMIT_MS }, (error, out, err) =>
      done({ ok: !error, out, said: `${out}${err}`.trim() }),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
const convert = async (way, db, input) => {
  const { ok, out, said } = await program(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), join(HERE, 'log.ts'), way, db], { input });
  if (!ok) throw new Error(`The log could not be turned into the phone's database or back: ${said.slice(0, 600)}`);
  return out;
};

/**
 * Runs one script. Gives back what the phone then keeps and is set to.
 * @param stored what the browser keeps, as Playwright gives it
 * @throws when the script fails, or needs what only an iPhone has
 */
export async function beside(script, { stored, settings = SETTINGS, origin }) {
  const home = mkdtempSync(join(tmpdir(), 'telic-web-phone-'));
  try {
    const app = join(home, 'Containers/Data/Application/web');
    const db = join(app, 'Documents/SQLite/telic.db');
    mkdirSync(dirname(db), { recursive: true });
    writeFileSync(join(home, 'settings.json'), JSON.stringify(settings));
    const next = structuredClone(stored ?? { cookies: [], origins: [] });
    let mine = next.origins.find((o) => o.origin === origin);
    if (!mine) next.origins.push((mine = { origin, localStorage: [] }));
    const item = mine.localStorage.find((i) => i.name === LOG_KEY);
    const before = item?.value ?? '';
    await convert('to-file', db, before);
    // The small settings, in the file the phone's AsyncStorage keeps them in.
    const small = join(app, 'Library/Application Support/com.telic.ios/RCTAsyncLocalStorage_V1/manifest.json');
    mkdirSync(dirname(small), { recursive: true });
    writeFileSync(small, JSON.stringify(Object.fromEntries(mine.localStorage.filter((i) => i !== item).map((i) => [i.name, i.value]))));

    const { ok, said } = await program('bash', [resolve(script)], {
      // The browser's own time zone (app.mjs), so a script and the app agree on what today is.
      env: { UDID: 'web-phone', TELIC_WEB_PHONE: home, TZ: 'UTC', PATH: `${join(HERE, 'bin')}${delimiter}${process.env.PATH}` },
    });
    const only = join(home, 'only-an-iphone');
    if (existsSync(only))
      throw new Error(`${script} needs what only an iPhone has (${readFileSync(only, 'utf8').trim()}). List the flow in scripts/flows/iphone-only.json, with the reason.`);
    if (!ok) throw new Error(`${script} failed: ${said.slice(-600) || 'it said nothing, or took over 2 minutes'}`);

    const settled = existsSync(small) ? JSON.parse(readFileSync(small, 'utf8')) : {};
    mine.localStorage = [
      ...Object.entries(settled).flatMap(([name, value]) => (typeof value === 'string' ? [{ name, value }] : [])),
      // A script may have emptied the app, as if it was just installed.
      ...(existsSync(db) ? [{ name: LOG_KEY, value: await convert('from-file', db) }] : []),
    ];
    return { stored: next, settings: JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8')) };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
