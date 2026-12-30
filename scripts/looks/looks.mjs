#!/usr/bin/env node
/**
 * Pictures of every screen, from the web build, and the faults a picture can show.
 *   npm run looks                     every screen, in light, dark and large text
 *   npm run looks -- --only Food      screens whose name starts with Food
 *   npm run looks -- --forget-fixed   take faults that are gone off the known list. It never adds one
 *
 * Pictures and report.json go to screens/web/. A fault that was there when this was made is in known.json: it is
 * counted on every run and does not fail it. Anything new does.
 *
 * Nothing leaves the machine: every request to another address is refused, and reported as a fault.
 * "Large" is every text at 135%, as on the canvas. It is not the iPhone's own text size. That is proven by the walk.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { availableParallelism } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

import { enlarge, inspect } from './inspect.mjs';
import { NOT_SCREENS, NOW, SCREENS } from './screens.mjs';

const SITE = 'dist/looks';
const OUT = 'screens/web';
const KNOWN = 'scripts/looks/known.json';
const PHONE = { width: 402, height: 874 };
/** A list of 600 exercises is not drawn to its end. */
const TALLEST = 4000;
const RULES = { target: 44, contrast: 4.5 };
const MODES = [
  { id: 'light', suffix: '', colorScheme: 'light' },
  { id: 'dark', suffix: '-Dark', colorScheme: 'dark' },
  { id: 'large', suffix: '-Large', colorScheme: 'light', text: 1.35 },
];

const stop = (m) => {
  console.error(m);
  process.exit(1);
};
const args = process.argv.slice(2);
const only = args.includes('--only') ? (args[args.indexOf('--only') + 1] ?? stop('Say which screen: --only Food')) : null;
const screens = SCREENS.filter((s) => !only || s.name.toLowerCase().startsWith(only.toLowerCase()));
if (!screens.length) stop(`No screen is called ${only}. They are: ${SCREENS.map((s) => s.name).join(', ')}`);

const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).replace(/\\/g, '/'));

const listed = new Set([...SCREENS.map((s) => s.route), ...NOT_SCREENS]);
const routes = files('src/app')
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('_layout.tsx'))
  .map((f) => f.slice('src/app/'.length, -'.tsx'.length));
const missing = routes.filter((r) => !listed.has(r));
if (missing.length) stop(`No picture for ${missing.join(', ')}. Add it to scripts/looks/screens.mjs.`);
const gone = [...listed].filter((r) => !routes.includes(r));
if (gone.length) stop(`scripts/looks/screens.mjs names ${gone.join(', ')}, which src/app does not have.`);

/** Builds the web app, unless nothing it is made of has changed. */
function build() {
  const hash = createHash('sha256');
  for (const f of [
    ...files('src').filter((f) => !f.includes('__tests__')),
    ...files('assets'),
    'package-lock.json',
    'app.config.ts',
    'tsconfig.json',
  ].sort())
    hash.update(f).update(readFileSync(f));
  const stamp = hash.digest('hex');
  const at = join(SITE, 'stamp');
  if (existsSync(at) && readFileSync(at, 'utf8') === stamp) return;
  rmSync(SITE, { recursive: true, force: true });
  // No server address, so the app has nowhere to back up to.
  const r = spawnSync('npx', ['--no', '--', 'expo', 'export', '--platform', 'web', '--output-dir', SITE], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, CI: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: '', EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '' },
  });
  if (r.status !== 0) stop(`The web build failed.\n${r.stdout}\n${r.stderr}`);
  writeFileSync(at, stamp);
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};
function serve() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = join(SITE, path);
    const real = file.startsWith(join(SITE)) && existsSync(file) && statSync(file).isFile();
    // Any other address is a screen, and the app itself finds it.
    if (!real && extname(path) && !path.includes('[')) return res.writeHead(404).end();
    const send = real ? file : join(SITE, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(send)] ?? 'application/octet-stream' }).end(readFileSync(send));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/** Playwright's own browser, or the Chrome that GitHub's machines have. */
const launch = () =>
  chromium.launch().catch((error) => chromium.launch({ channel: 'chrome' }).catch(() => Promise.reject(error)));

/**
 * Waits until the screen has something of its own and has stopped changing. The tab bar is not the screen's own: it
 * is there while the rest still loads. Still means half a second and 20 drawn frames without a change, because a page
 * that is busy draws none, and a slow machine would otherwise take its picture too early.
 */
const settle = async (page) => {
  // Counted afresh each time: what was still before the page was changed says nothing about it now.
  await page.evaluate(() => {
    delete globalThis.__looks;
  });
  await page.waitForFunction(
    () => {
      const w = globalThis;
      const now = document.body.innerHTML.length + document.body.innerText.length;
      const bar = [...document.querySelectorAll('[role=tablist]')].reduce((n, e) => n + e.innerText.length, 0);
      if (w.__looks?.size !== now || document.fonts.status !== 'loaded')
        w.__looks = { size: now, since: performance.now(), frames: 0 };
      w.__looks.frames++;
      return (
        document.body.innerText.length - bar > 2 &&
        // A picture far below the screen is never fetched, so only those in sight are waited for.
        [...document.images].every((i) => i.complete || i.getBoundingClientRect().top > innerHeight) &&
        w.__looks.frames > 20 &&
        performance.now() - w.__looks.since > 500
      );
    },
    null,
    { timeout: 60_000, polling: 'raf' },
  );
};

/** Tall enough that nothing has to be scrolled, so the picture and the checks see the whole screen. */
const fit = async (page) => {
  const more = await page.evaluate(() =>
    Math.max(
      0,
      ...[...document.querySelectorAll('*')]
        .filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY))
        .map((e) => e.scrollHeight - e.clientHeight),
    ),
  );
  if (more > 0) await page.setViewportSize({ width: PHONE.width, height: Math.min(TALLEST, PHONE.height + more) });
};

async function selfTest(browser) {
  const page = await browser.newPage({ viewport: PHONE });
  await page.setContent(readFileSync('scripts/looks/selftest.html', 'utf8'));
  const got = (await page.evaluate(inspect, RULES)).map((f) => `${f.kind}:${f.what.replace(/ \(.*\)$/, '')}`).sort();
  const want = (await page.locator('[data-expect]').evaluateAll((all) => all.map((e) => e.dataset.expect))).sort();
  await page.close();
  if (got.join('\n') !== want.join('\n'))
    stop(
      `The checks themselves are broken (scripts/looks/selftest.html).\nExpected:\n  ${want.join('\n  ')}\nFound:\n  ${got.join('\n  ')}`,
    );
}

async function look(browser, origin, seed, screen, mode) {
  const context = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    colorScheme: mode.colorScheme,
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  const faults = [];
  const path = screen.path.replace(/:(\w+)/g, (_, k) => seed.ids[k]);
  try {
    await context.route(
      (url) => url.origin !== origin && !/^(data|blob):$/.test(url.protocol),
      (route) => {
        faults.push({ kind: 'network', what: new URL(route.request().url()).origin });
        return route.abort();
      },
    );
    await context.addInitScript((items) => {
      for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
    }, seed.states[screen.state]);
    const page = await context.newPage();
    await page.clock.setFixedTime(NOW);
    page.on('pageerror', (e) => faults.push({ kind: 'error', what: e.message.split('\n')[0].slice(0, 160) }));
    page.on(
      'console',
      (m) =>
        m.type() === 'error' &&
        !/ERR_FAILED/.test(m.text()) &&
        faults.push({ kind: 'error', what: m.text().split('\n')[0].slice(0, 160) }),
    );
    await page.goto(origin + path);
    await settle(page).catch(() =>
      faults.push({ kind: 'blank', what: 'nothing on the screen but the tab bar, or it never stops changing' }),
    );
    if (mode.text) await page.evaluate(enlarge, mode.text);
    await fit(page);
    await settle(page).catch(() => faults.push({ kind: 'blank', what: 'it never stops changing once it is drawn whole' }));
    if (mode.text) {
      // Rows that came into view when the page grew.
      await page.evaluate(enlarge, mode.text);
      await fit(page);
      await settle(page).catch(() => faults.push({ kind: 'blank', what: 'it never stops changing at this text size' }));
    }
    const now = new URL(page.url());
    if (now.pathname !== path.split('?')[0]) faults.push({ kind: 'moved', what: `opened ${path}, ended on ${now.pathname}` });
    faults.push(...(await page.evaluate(inspect, RULES)));
    await page.screenshot({ path: `${OUT}/${screen.name}${mode.suffix}.png` });
  } catch (error) {
    faults.push({ kind: 'error', what: String(error.message).split('\n')[0] });
  } finally {
    await context.close();
  }
  return [...new Set(faults.map((f) => `${screen.name}|${mode.id}|${f.kind}|${f.what}`))];
}

mkdirSync(OUT, { recursive: true });
const seed = JSON.parse(
  execFileSync('npx', ['--no', '--', 'tsx', 'scripts/looks/seed.ts'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
  }),
);
const browser = await launch();
await selfTest(browser);
build();
const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;

const jobs = screens.flatMap((s) => MODES.map((m) => [s, m]));
const total = jobs.length;
const faults = [];
await Promise.all(
  Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) faults.push(...(await look(browser, origin, seed, ...job)));
  }),
);
await browser.close();
server.close();

faults.sort();
const known = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : [];
const fresh = faults.filter((f) => !known.includes(f));
const names = new Set(screens.map((s) => s.name));
const fixed = known.filter((k) => names.has(k.split('|')[0]) && !faults.includes(k));
writeFileSync(`${OUT}/report.json`, `${JSON.stringify({ faults, fresh, fixed }, null, 2)}\n`);
if (args.includes('--forget-fixed') && fixed.length)
  writeFileSync(
    KNOWN,
    `${JSON.stringify(
      known.filter((k) => !fixed.includes(k)),
      null,
      2,
    )}\n`,
  );

console.log(`${total} pictures in ${OUT}/`);
console.log(`${faults.length - fresh.length} faults that were there before (${KNOWN}).`);
if (fixed.length)
  console.log(
    `${fixed.length} known faults are gone${args.includes('--forget-fixed') ? ' and off the list' : '. Take them off the list: npm run looks -- --forget-fixed'}.`,
  );
if (fresh.length) stop(`${fresh.length} new:\n${fresh.map((f) => `  ${f.split('|').join('  ')}`).join('\n')}`);
