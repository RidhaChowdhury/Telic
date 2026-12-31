/** Plays a loaded flow (load.mjs) on a web page. Times and meanings are Maestro's. */
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createContext, runInContext } from 'node:vm';

import { snapshot } from './dom.mjs';
import { badValue, FlowError, isNumber, load } from './load.mjs';
import { describe, find, onScreen } from './match.mjs';

/** The screen of the iPhone 17 Pro of the walk, in points, with its status bar and its home bar. */
export const SCREEN = { width: 402, height: 874 };
export const SAFE = { top: 62, bottom: 34 };
/**
 * The window of the browser: that screen below the status bar. The web build does not leave the status bar free by
 * itself, so a taller window would hold more than the phone does. The room for the home bar the app keeps itself.
 */
export const PHONE = { width: SCREEN.width, height: SCREEN.height - SAFE.top };
/** A flow's points are the phone's screen. The window starts under the status bar. */
const inWindow = ({ x, y }) => ({ x, y: y - SAFE.top });
const MIDDLE = inWindow({ x: SCREEN.width / 2, y: SCREEN.height / 2 });
/**
 * The screens of src/app/_layout.tsx that a swipe from the left edge does not leave: those with the gesture switched
 * off, and sheets and modals, which iOS closes downward. A test holds this to that file.
 */
export const NO_BACK_GESTURE = /^\/(onboarding|workout|lift\/(workout|summary|rest|picker|create)|scan|add|consent)(\/|$)/;
const LOOKUP = 17_000;
const OPTIONAL_LOOKUP = 7_000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Fills every ${...} by running it. */
function fill(text, run) {
  let out = '';
  for (let i = 0; i < text.length;) {
    if (!text.startsWith('${', i)) {
      out += text[i++];
      continue;
    }
    let depth = 1;
    let j = i + 2;
    for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    if (depth) return out + text.slice(i);
    out += String(run(text.slice(i + 2, j - 1)));
    i = j;
  }
  return out;
}

/** In what is looked for or typed, a name that holds nothing would read as the word "undefined". */
const held = (run) => (code) => {
  const value = run(code);
  if (value === undefined || value === null) throw new Error(`\${${code}} has no value`);
  return value;
};

const filled = (value, run, key) => {
  if (typeof value === 'string') return fill(value, key === 'id' || key === 'text' ? held(run) : run);
  if (Array.isArray(value)) return value.map((v) => filled(v, run, key));
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, filled(v, run, k)]));
  return value;
};

const falsy = (v) => !v.trim() || /^(false|undefined|null)$/i.test(v) || Number(v) === 0;

/**
 * @param app { open(): Promise<Page>, close(), clear(), link(url) } The app under test.
 * @returns the player: play(flow) throws a FlowError with `at`, the command and its line.
 */
export function player({ app, appId, env = {}, shots, log = () => {}, patience = {} }) {
  const lookup = patience.lookup ?? LOOKUP;
  const optionalLookup = patience.optional ?? OPTIONAL_LOOKUP;
  const globals = createContext({ output: {}, maestro: { copiedText: '', platform: 'ios' }, ...env });
  const run = (code) => runInContext(code, globals, { timeout: 5_000 });
  let page = null;
  let home = false;
  let touched = Date.now();
  const skipped = [];
  const warned = [];

  const running = () => {
    if (!page) throw new Error('The app is not running');
    if (home) throw new Error('The app is not in front: Home was pressed');
    return page;
  };
  /** Maestro waits for the screen to stop changing after it has done something. */
  const settle = async (most = 3_000) => {
    if (!page || home) return;
    const end = Date.now() + most;
    let before = null;
    let same = 0;
    while (Date.now() < end && same < 2) {
      const now = await page
        .evaluate(() => {
          // A sum of the page, not the page: it is asked many times a second.
          let sum = 0;
          const html = document.body.innerHTML;
          for (let i = 0; i < html.length; i++) sum = (sum * 31 + html.charCodeAt(i)) | 0;
          const moving = document
            .getAnimations()
            .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
          return `${html.length} ${sum} ${moving.length}`;
        })
        .catch(() => null);
      same = now !== null && now === before ? same + 1 : 0;
      before = now;
      await sleep(80);
    }
  };
  const acted = async (most) => {
    await settle(most);
    touched = Date.now();
  };
  /** What is left of a wait, counted from the last thing done. */
  const left = (ms) => Math.max(0, ms - (Date.now() - touched));
  const look = async () => {
    if (!page || home) return [];
    for (let tries = 0; ; tries++) {
      try {
        return await page.evaluate(snapshot);
      } catch (error) {
        // The page is between two addresses.
        if (tries > 20) throw error;
        await sleep(100);
      }
    }
  };

  /** The best match, waited for. null when the time is up. */
  const seek = async (sel, ms, from = (nodes) => onScreen(nodes)) => {
    const end = Date.now() + ms;
    for (;;) {
      const nodes = await look();
      const found = find(nodes, sel, from(nodes))[0];
      if (found) return found;
      if (Date.now() >= end) return null;
      await sleep(100);
    }
  };
  /** True once nothing matches. Never true while there is no screen to look at. */
  const gone = async (sel, ms) => {
    running();
    await settle();
    const end = Date.now() + ms;
    for (;;) {
      const nodes = await look();
      if (onScreen(nodes).length && !find(nodes, sel).length) return true;
      if (Date.now() >= end) return false;
      await sleep(100);
    }
  };
  const holds = async (cond, ms) => {
    if ('platform' in cond && String(cond.platform).toLowerCase() !== 'ios') return false;
    if ('true' in cond && falsy(String(cond.true))) return false;
    if (cond.visible && !(await seek(cond.visible, ms))) return false;
    if (cond.notVisible && (home || !page ? true : await gone(cond.notVisible, ms)) !== true) return false;
    return true;
  };

  const missing = async (sel) => {
    const nodes = await look();
    const hidden = find(
      nodes,
      sel,
      nodes.map((n, i) => ({ ...n, i })),
    );
    const why = hidden.length ? ' It is in the page, but off the screen, covered or transparent.' : '';
    return new Error(`Nothing on the screen matches ${describe(sel)}.${why}`);
  };
  const need = async (sel, optional) =>
    (await seek(sel, left(optional ? optionalLookup : lookup))) ?? Promise.reject(await missing(sel));

  const place = (text, area = { x: 0, y: -SAFE.top, w: SCREEN.width, h: SCREEN.height }) => {
    const m = /^\s*([\d.]+)(%?)\s*,\s*([\d.]+)(%?)\s*$/.exec(text);
    if (!m) throw new Error(`Not a point: ${text}`);
    return {
      x: area.x + (m[2] ? (area.w * m[1]) / 100 : Number(m[1])),
      y: area.y + (m[4] ? (area.h * m[3]) / 100 : Number(m[3])),
    };
  };

  /** A finger: it scrolls what scrolls under it, and gives its events to what listens. */
  const drag = async (from, to, ms) => {
    const p = running();
    const cdp = await p.context().newCDPSession(p);
    const clamp = (q) => ({ x: Math.min(PHONE.width - 1, Math.max(1, q.x)), y: Math.min(PHONE.height - 1, Math.max(1, q.y)) });
    const [a, b] = [clamp(from), clamp(to)];
    const touch = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y }] : [] });
    await touch('touchStart', a);
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      await sleep(ms / steps);
      await touch('touchMove', { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
    }
    await touch('touchEnd');
    await cdp.detach();
  };
  /**
   * The iPhone's back gesture, which a browser does not have: from the left edge to the right goes where the back
   * button of the header goes. With no such button, or on a screen that keeps the gesture off, it is a plain swipe.
   */
  const goBack = async (from, to) => {
    if (from.x > 20 || to.x - from.x < SCREEN.width / 3) return false;
    if (NO_BACK_GESTURE.test(new URL(running().url()).pathname)) return false;
    const button = find(await look(), { text: 'Go back' })[0];
    if (!button) return false;
    await running().mouse.click(button.box.x + button.box.w / 2, button.box.y + button.box.h / 2);
    return true;
  };

  /** Where Maestro's finger goes for a direction, from the middle of the screen or from an element. */
  const swipeTo = (direction, from) => {
    const { width: w, height: h } = SCREEN;
    const start =
      from ??
      inWindow(
        {
          UP: { x: w / 2, y: h * 0.9 },
          DOWN: { x: w / 2, y: h * 0.2 },
          LEFT: { x: w * 0.9, y: h / 2 },
          RIGHT: { x: w * 0.1, y: h / 2 },
        }[direction],
      );
    const end = {
      UP: { x: start.x, y: inWindow({ x: 0, y: h * 0.1 }).y },
      DOWN: { x: start.x, y: inWindow({ x: 0, y: h * 0.9 }).y },
      LEFT: { x: w * 0.1, y: start.y },
      RIGHT: { x: w * 0.9, y: start.y },
    }[direction];
    return [start, end];
  };
  /** One step of a scroll, without the momentum of a finger, so the same step each time. */
  const roll = async (direction, part = 0.4) => {
    const p = running();
    // Where Maestro's finger starts: the middle of the phone's screen, which a panel at the bottom leaves free.
    await p.mouse.move(MIDDLE.x, MIDDLE.y);
    const [dx, dy] = { DOWN: [0, 1], UP: [0, -1], RIGHT: [1, 0], LEFT: [-1, 0] }[direction];
    await p.mouse.wheel(dx * SCREEN.width * part, dy * SCREEN.height * part);
  };

  const COMMANDS = {
    async launchApp({ arg }) {
      if (arg.appId && arg.appId !== appId) throw new Error(`Only an iPhone has ${arg.appId}`);
      if (arg.arguments) throw new Error('The web build takes no launch arguments');
      if (arg.clearState === true) {
        await app.close();
        await app.clear();
        page = null;
      }
      if (page && arg.stopApp === false) {
        if (home) await visibility('visible');
        home = false;
      } else {
        await app.close();
        home = false;
        page = await app.open(arg.permissions);
      }
      await acted(10_000);
    },
    async stopApp() {
      await app.close();
      page = null;
      home = false;
    },
    async openLink({ arg }) {
      page = await app.link(String(arg.link));
      home = false;
      await acted(10_000);
    },
    async tapOn(c) {
      await tap(c, false);
    },
    async longPressOn(c) {
      await tap(c, true);
    },
    async assertVisible({ arg, optional }) {
      running();
      await need(arg, optional);
    },
    async assertNotVisible({ arg }) {
      if (!(await gone(arg, left(optionalLookup))))
        throw new Error(`Still on the screen, or no screen to look at: ${describe(arg)}`);
    },
    async extendedWaitUntil({ arg, optional, skip }) {
      const ms = Number(arg.timeout ?? (optional ? optionalLookup : lookup));
      running();
      if (skip) {
        skipped.push(`wait for "${arg.visible.text}": ${skip}`);
        return;
      }
      if (arg.visible && !(await seek(arg.visible, ms))) throw await missing(arg.visible);
      if (arg.notVisible && !(await gone(arg.notVisible, ms)))
        throw new Error(`Still on the screen after ${ms} ms: ${describe(arg.notVisible)}`);
    },
    async scrollUntilVisible({ arg, skip }) {
      running();
      if (skip) {
        skipped.push(`scrollUntilVisible "${arg.element.text}": ${skip}`);
        return;
      }
      const direction = arg.direction ?? 'DOWN';
      const enough = Number(arg.visibilityPercentage ?? 100) / 100;
      const end = Date.now() + Number(arg.timeout ?? 20_000);
      let centring = 0;
      do {
        const found = await seek(arg.element, 500);
        if (found) {
          if (String(arg.centerElement) === 'true' && found.shown > 0.1 && centring <= 4) {
            const y = found.y + found.h / 2;
            const x = found.x + found.w / 2;
            const margin = direction === 'UP' || direction === 'DOWN' ? SCREEN.height / 5 : SCREEN.width / 5;
            const near = {
              DOWN: y < MIDDLE.y + margin,
              UP: y > MIDDLE.y - margin,
              RIGHT: x < MIDDLE.x + margin,
              LEFT: x > MIDDLE.x - margin,
            }[direction];
            if (near) return;
            centring++;
          } else if (found.shown >= enough - 0.01) return;
        }
        await roll(direction, found ? 0.2 : 0.4);
        await acted(1_000);
      } while (Date.now() < end);
      throw await missing(arg.element);
    },
    async scroll() {
      await roll('DOWN', 0.4);
      await acted();
    },
    async swipe({ arg, optional }) {
      running();
      let from, to;
      if (arg.from) {
        const n = await need(arg.from, optional);
        [from, to] = swipeTo(arg.direction, { x: n.box.x + n.box.w / 2, y: n.box.y + n.box.h / 2 });
      } else if (arg.start) [from, to] = [place(arg.start), place(arg.end)];
      else [from, to] = swipeTo(arg.direction);
      if (await goBack(from, to)) return acted();
      await drag(from, to, Number(arg.duration ?? 400));
      await acted();
    },
    async inputText({ arg }) {
      const p = running();
      if (!(await p.evaluate(() => document.activeElement?.matches('input,textarea,[contenteditable]'))))
        throw new Error('No field has the keyboard');
      await p.keyboard.type(String(arg.text), { delay: 20 });
      await acted();
    },
    async eraseText({ arg }) {
      const p = running();
      if (!(await p.evaluate(() => document.activeElement?.matches('input,textarea,[contenteditable]'))))
        throw new Error('No field has the keyboard');
      await p.keyboard.press('End');
      for (let i = Number(arg.charactersToErase ?? 50); i > 0; i--) await p.keyboard.press('Backspace');
      await acted();
    },
    async pressKey({ arg }) {
      const key = String(arg.key).toLowerCase();
      if (key === 'lock') throw new Error('Only an iPhone has a lock screen');
      if (key === 'home') {
        running();
        await visibility('hidden');
        home = true;
        touched = Date.now();
        return;
      }
      await running().keyboard.press(key === 'enter' ? 'Enter' : 'Backspace');
      await acted();
    },
    async waitForAnimationToEnd({ arg }) {
      if (home) return;
      running();
      await settle(Number(arg.timeout ?? 15_000));
    },
    async copyTextFrom({ arg, optional }) {
      running();
      const n = await need(arg, optional);
      globals.maestro.copiedText = n.texts[0] ?? n.holds ?? '';
    },
    async evalScript({ arg }) {
      // Already run when the line was filled in.
      if (!arg.ran) run(String(arg.script));
    },
    async runScript({ arg, script }) {
      const before = Object.fromEntries(Object.keys(arg.env ?? {}).map((k) => [k, globals[k]]));
      Object.assign(globals, arg.env);
      try {
        // Each script has its own names, as in Maestro.
        run(`(() => {\n${readFileSync(script, 'utf8')}\n})()`);
      } finally {
        Object.assign(globals, before);
      }
    },
    async assertTrue({ arg }) {
      if (falsy(String(arg.condition))) throw new Error('The condition is false');
    },
    async takeScreenshot({ arg }) {
      // With Home pressed, a phone would picture its home screen.
      if (home) return;
      const p = running();
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      await p.screenshot({ path: join(shots, `${basename(String(arg.path))}.png`) });
    },
    async runFlow(c) {
      const { arg } = c;
      if (arg.when && !(await holds(arg.when, left(optionalLookup)))) return;
      if (c.skip) {
        skipped.push(`${arg.file}: ${c.skip}`);
        return;
      }
      const extra = { ...c.flow?.env, ...arg.env };
      const before = Object.fromEntries(Object.keys(extra).map((k) => [k, globals[k]]));
      Object.assign(globals, extra);
      try {
        await commands(c.commands ?? c.flow.commands);
      } finally {
        Object.assign(globals, before);
      }
    },
    async repeat(c) {
      const filledTimes = c.arg.times === undefined ? null : fill(String(c.arg.times), run);
      if (filledTimes !== null && !isNumber(filledTimes, true, 0)) throw new Error(`times is no number: ${filledTimes}`);
      const times = filledTimes === null ? Infinity : Number(filledTimes);
      const end = Date.now() + 120_000;
      for (let i = 0; i < times; i++) {
        if (c.arg.while) {
          const cond = filled(c.arg.while, run);
          const wrong = badValue(cond);
          if (wrong) throw new Error(wrong);
          if (!(await holds(cond, left(optionalLookup)))) return;
        }
        if (Date.now() > end) throw new Error('repeat ran for two minutes and did not end');
        await commands(c.commands);
      }
    },
  };

  const visibility = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      Object.defineProperty(document, 'hidden', { value: value === 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  async function tap({ arg, optional }, long) {
    const p = running();
    let at;
    const { point, repeat, delay, waitToSettleTimeoutMs, ...sel } = arg;
    if (Object.keys(sel).length) {
      await settle();
      const n = await need(sel, optional);
      const middle = { x: n.x + n.w / 2, y: n.y + n.h / 2 };
      const seen = middle.x > 0 && middle.x < PHONE.width && middle.y > 0 && middle.y < PHONE.height;
      at = point
        ? place(point, { x: n.x, y: n.y, w: n.w, h: n.h })
        : seen
          ? middle
          : { x: n.box.x + n.box.w / 2, y: n.box.y + n.box.h / 2 };
    } else at = place(point);
    for (let i = 0; i < Number(repeat ?? 1); i++) {
      if (i) await sleep(Number(delay ?? 100));
      await p.mouse.move(at.x, at.y);
      await p.mouse.down();
      await sleep(long ? 3_000 : 30);
      await p.mouse.up();
    }
    await acted(Number(waitToSettleTimeoutMs ?? 3_000));
  }

  async function one(c) {
    const started = Date.now();
    try {
      // What a condition or a loop says is filled in when it is asked.
      let arg = c.arg;
      if (c.name === 'repeat') arg = c.arg;
      else if (c.name === 'evalScript') {
        fill(String(c.arg.script), run);
        arg = { ran: c.arg.script.includes('${'), script: c.arg.script };
      } else arg = filled(c.arg, run);
      const wrong = c.name !== 'repeat' && c.name !== 'evalScript' && badValue(arg);
      if (wrong) throw new Error(wrong);
      await COMMANDS[c.name]({ ...c, arg });
    } catch (error) {
      if (error instanceof FlowError) throw error;
      const message = String(error.message).split('\n')[0];
      if (!c.optional) throw new FlowError(`${c.name}: ${c.label ? `${c.label}. ` : ''}${message}`, c.at);
      warned.push(`${c.name} at ${c.at.file}:${c.at.line}: ${message}`);
    }
    log(`${c.name} ${c.at.file}:${c.at.line} ${Date.now() - started} ms`);
  }
  async function commands(list) {
    for (const c of list) await one(c);
  }

  return {
    play: (flow) => {
      Object.assign(globals, flow.env, env);
      return commands(flow.commands);
    },
    page: () => page,
    look,
    skipped,
    warned,
  };
}

export { load };
