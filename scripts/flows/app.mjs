/** The app under test: one browser context, which is the phone's storage, and the page that is the app running. */
import { createServer, request } from 'node:http';

import { PHONE, SAFE } from './engine.mjs';

/** How long what an app sent as it was closed gets to arrive, before the phone goes and takes it along. */
const LAST_WORDS = 2_000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * The only way out of the browser. It hands on what is for the app's own server and refuses all else, and says so.
 * A proxy sees what the page's own routes do not: what is sent with keepalive or as the app closes.
 */
async function doorway(origin, faults) {
  const refuse = (where) => faults.push(`A request left the machine and was refused: ${where}`);
  const server = createServer((req, res) => {
    const url = new URL(req.url, origin);
    if (url.origin !== origin) {
      refuse(url.origin);
      return res.writeHead(502).end();
    }
    const on = request(url, { method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    on.on('error', () => res.destroy());
    req.pipe(on);
  });
  // https and sockets ask for a tunnel.
  server.on('connect', (req, socket) => {
    refuse(req.url);
    socket.on('error', () => {});
    socket.end('HTTP/1.1 502 Refused\r\n\r\n');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** @param settings what scripts beside the flow set the phone to (beside.mjs) */
export async function phone({ browser, origin, state, settings = {} }) {
  let context;
  let page = null;
  /** What a phone would not show and still fails the flow. */
  const faults = [];
  const door = await doorway(origin, faults);
  const make = async (storageState) => {
    context = await browser.newContext({
      viewport: PHONE,
      hasTouch: true,
      reducedMotion: 'reduce',
      locale: 'en-US',
      timezoneId: 'UTC',
      serviceWorkers: 'block',
      storageState,
      proxy: { server: door.url },
      colorScheme: settings.appearance ?? 'light',
      contrast: settings.contrast ? 'more' : 'no-preference',
      ...(settings.place && { geolocation: settings.place }),
      ...(settings.mayLocate && { permissions: ['geolocation'] }),
    });
  };
  await make(state);

  const load = async (path) => {
    page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: SAFE.bottom } });
    page.on('pageerror', (e) => faults.push(`The app threw: ${e.message.split('\n')[0]}`));
    await page.goto(origin + path);
    await page.waitForFunction(() => document.body.innerText.trim().length > 2, null, { timeout: 60_000 });
    return page;
  };
  /** Ends the app as a phone does, so what it sends on its way out is seen too. */
  const leave = async () => {
    if (!page) return;
    await page.goto('about:blank').catch(() => {});
    await page.close().catch(() => {});
    page = null;
  };

  const switchOff = async () => {
    await leave();
    // On a busy machine a request can be a second or more on its way.
    await sleep(LAST_WORDS);
    await context.close().catch(() => {});
  };

  return {
    faults,
    async open(permissions) {
      if (permissions) {
        const location = permissions.location ?? permissions.all;
        await context.clearPermissions();
        if (['allow', 'always', 'inuse'].includes(location)) await context.grantPermissions(['geolocation'], { origin });
      }
      return load('/');
    },
    async link(url) {
      const m = /^telic:\/\/\/?(.*)$/.exec(url);
      if (!m) throw new Error(`Only a telic:// link opens the app: ${url}`);
      // A link does not end the app: what it was about to save is saved first.
      if (page) {
        await sleep(1_500);
        await leave();
      }
      return load(`/${m[1]}`);
    },
    close: leave,
    async clear() {
      await switchOff();
      await make();
    },
    /** What the phone keeps, once the app has had a moment to save. */
    async stored() {
      if (page) await sleep(1_500);
      return context.storageState({ indexedDB: true });
    },
    /** Closes the app and the phone. Only now are the faults all there. */
    async end() {
      await switchOff();
      door.close();
    },
  };
}
