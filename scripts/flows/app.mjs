/** The app under test: one browser context, which is the phone's storage, and the page that is the app running. */
import { PHONE } from './engine.mjs';

/** iPhone 17 Pro, in points. */
const SAFE = { top: 62, bottom: 34 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function phone({ browser, origin, state }) {
  let context;
  let page = null;
  /** What a phone would not show and still fails the flow. */
  const faults = [];
  const make = async (storageState) => {
    context = await browser.newContext({
      viewport: PHONE,
      hasTouch: true,
      reducedMotion: 'reduce',
      locale: 'en-US',
      timezoneId: 'UTC',
      serviceWorkers: 'block',
      storageState,
    });
    await context.route(
      (url) => url.origin !== origin && !/^(data|blob):$/.test(url.protocol),
      (route) => {
        faults.push(`A request left the machine and was refused: ${new URL(route.request().url()).origin}`);
        return route.abort();
      },
    );
    await context.routeWebSocket(/.*/, (socket) => {
      faults.push(`A socket to another machine was refused: ${new URL(socket.url()).origin}`);
      socket.close();
    });
  };
  await make(state);

  const load = async (path) => {
    page = await context.newPage();
    // The room the status bar and the home bar take on the phone the walk uses. Without it a screen holds more
    // than on the phone, and a flow that scrolls until it sees one thing stops short of the next.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: SAFE });
    page.on('pageerror', (e) => faults.push(`The app threw: ${e.message.split('\n')[0]}`));
    await page.goto(origin + path);
    await page.waitForFunction(() => document.body.innerText.trim().length > 2, null, { timeout: 60_000 });
    return page;
  };

  return {
    faults,
    async open(permissions) {
      if (permissions) {
        const location = permissions.location ?? permissions.all;
        await context.clearPermissions();
        if (location === 'always' || location === 'inuse') await context.grantPermissions(['geolocation'], { origin });
      }
      return load('/');
    },
    async link(url) {
      const m = /^telic:\/\/\/?(.*)$/.exec(url);
      if (!m) throw new Error(`Only a telic:// link opens the app: ${url}`);
      // A link does not end the app: what it was about to save is saved first.
      if (page) {
        await sleep(1_500);
        await page.close();
      }
      return load(`/${m[1]}`);
    },
    async close() {
      await page?.close();
      page = null;
    },
    async clear() {
      await context.close();
      await make();
    },
    /** What the phone keeps, once the app has had a moment to save. */
    async stored() {
      if (page) await sleep(1_500);
      return context.storageState({ indexedDB: true });
    },
    end: () => context.close(),
  };
}
