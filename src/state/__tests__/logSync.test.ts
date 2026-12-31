import { createElement } from 'react';

import type { z } from 'zod';

import type { Consent } from '@/contracts/consent';

import { LogProvider, useLog, useLogActions, type LogActions, type LogSnapshot } from '../LogContext';
import { EMPTY_LOG, type LogState } from '../logStore';
import type { SyncApi } from '../syncRun';

/**
 * When the provider saves and backs up: the wiring between its store, the clock and the app coming and going. The
 * server is a stand-in that notes each call. It draws nothing, so React needs no real page to put it in.
 */
let wake: ((s: string) => void)[] = [];
jest.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, f: (s: string) => void) => {
      wake.push(f);
      return { remove: () => (wake = wake.filter((x) => x !== f)) };
    },
  },
}));
let mockApi: SyncApi;
jest.mock('@/data/api', () => ({
  backendConfigured: () => true,
  putConsents: (...a: Parameters<SyncApi['putConsents']>) => mockApi.putConsents(...a),
  getConsents: () => mockApi.getConsents(),
  pullEntries: (...a: Parameters<SyncApi['pullEntries']>) => mockApi.pullEntries(...a),
  pushChanges: (...a: Parameters<SyncApi['pushChanges']>) => mockApi.pushChanges(...a),
}));
const mockSave = jest.fn<Promise<void>, [LogState]>();
jest.mock('@/data/logPersistence', () => ({
  LogProblem: class {},
  createLogPersistence: () => ({ load: () => Promise.resolve(EMPTY_LOG), save: (s: LogState) => mockSave(s) }),
}));

// React asks the window which event it is in, and whether a frame has the focus. Neither.
Object.assign(globalThis, { window: { HTMLIFrameElement: class {} } });

interface Root {
  render: (what: unknown) => void;
  unmount: () => void;
}
const { createRoot } = jest.requireActual('react-dom/client') as { createRoot: (at: unknown) => Root };
const listens = { addEventListener: () => undefined, removeEventListener: () => undefined };
const page = {
  nodeType: 1,
  tagName: 'DIV',
  namespaceURI: 'http://www.w3.org/1999/xhtml',
  ...listens,
  ownerDocument: { nodeType: 9, ...listens },
};

/** What was asked of the server, in order. */
let calls: string[];
/** A sync that goes round without end fails the test here, where it would otherwise hang it. */
const note = (call: string) => {
  if (calls.push(call) > 40) throw new Error('too many calls');
};
const count = (call: string) => calls.filter((c) => c === call).length;

const server = (): SyncApi => {
  const held = new Map<string, z.infer<typeof Consent>>();
  return {
    putConsents: async (rows) => {
      note(rows.every((r) => r.granted) ? 'yes' : 'no');
      for (const r of rows) held.set(r.kind, r);
      return [...held.values()];
    },
    getConsents: async () => {
      note('answers');
      return [...held.values()];
    },
    pullEntries: async () => {
      note('pull');
      return { entries: [], deleted: [], cursor: '1', more: false };
    },
    pushChanges: async (changes) => {
      note('push');
      const ids = changes.map((c) => c.id);
      return { accepted: ids, versions: Object.fromEntries(ids.map((id) => [id, 1])), stale: [], invalid: [] };
    },
  };
};

/** Keeps the next call of this kind waiting until `open` is called. */
const hold = (name: 'pullEntries' | 'pushChanges') => {
  const answer = mockApi[name] as (arg: unknown) => Promise<unknown>;
  const gate = { open: () => undefined as void };
  const opened = new Promise<void>((r) => {
    gate.open = () => r();
  });
  Object.assign(mockApi, {
    [name]: async (arg: unknown) => {
      const out = await answer(arg);
      await opened;
      return out;
    },
  });
  return gate;
};

let log!: LogSnapshot & LogActions;
let root: Root;

const drawn = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r));
};
const pass = async (ms: number) => {
  await drawn();
  await jest.advanceTimersByTimeAsync(ms);
  await drawn();
};

beforeEach(async () => {
  // React works in immediates, which stay real.
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  wake = [];
  calls = [];
  mockApi = server();
  mockSave.mockReset().mockResolvedValue(undefined);
  const Reader = () => {
    log = { ...useLog((s) => s), ...useLogActions() };
    return null;
  };
  root = createRoot(page);
  root.render(createElement(LogProvider, null, createElement(Reader)));
  await pass(1000);
});
afterEach(() => {
  root.unmount();
  jest.useRealTimers();
});

/** A yes that has reached the server, with nothing left to do. */
const agreed = async () => {
  log.answerBackup(true);
  await pass(20_000);
  calls = [];
};

const leave = (to: 'active' | 'inactive' | 'background') => wake.forEach((f) => f(to));

it('saves at once when the app is left', async () => {
  mockSave.mockClear();
  log.addWater(250);
  leave('background');
  // No time has passed, so the wait after a change has not ended.
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0]![0].water).toHaveLength(1);
});

it('backs up a change eight seconds after it', async () => {
  await agreed();
  log.addWater(250);
  await pass(7900);
  expect(calls).toEqual([]);
  await pass(200);
  expect(count('push')).toBe(1);
});

it('tries a backup that failed again after a minute, for as long as it fails', async () => {
  await agreed();
  const works = mockApi.pushChanges;
  mockApi.pushChanges = async () => {
    note('push');
    throw new Error('offline');
  };
  log.addWater(250);
  await pass(8000);
  expect([count('push'), log.syncError]).toEqual([1, 'offline']);
  await pass(59_000);
  expect(count('push')).toBe(1);
  await pass(1000);
  expect(count('push')).toBe(2);
  // The same words a second time change nothing in the store, and it is still tried again.
  await pass(60_000);
  expect(count('push')).toBe(3);

  mockApi.pushChanges = works;
  await pass(60_000);
  expect([count('push'), log.syncError]).toEqual([4, null]);
});

it('sends a no at once', async () => {
  await agreed();
  log.answerBackup(false);
  await pass(0);
  expect(calls).toEqual(['no']);
});

it('sends nothing more once a no is given while a backup is on its way', async () => {
  log.addWater(250);
  const pull = hold('pullEntries');
  log.answerBackup(true);
  await pass(0);
  expect(calls).toEqual(['yes', 'pull']);
  log.answerBackup(false);
  pull.open();
  await pass(100_000);
  expect(calls).toEqual(['yes', 'pull', 'no']);
});

it('runs one backup at a time', async () => {
  await agreed();
  log.addWater(250);
  const push = hold('pushChanges');
  leave('active');
  await pass(0);
  leave('active');
  await pass(0);
  expect([count('answers'), count('push')]).toEqual([1, 1]);
  push.open();
  await pass(0);
  expect(count('push')).toBe(1);
});

it('asks the server again when the person comes back', async () => {
  await agreed();
  leave('active');
  await pass(0);
  expect(calls).toEqual(['answers', 'pull']);
});
