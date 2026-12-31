import { createElement } from 'react';

import { LogProblem } from '@/data/db/problem';

import { LogProvider, useLog, useLogActions, type LogActions, type LogSnapshot } from '../LogContext';
import { EMPTY_LOG, type LogState } from '../logStore';

/** The provider itself, on a log that does not load. It draws nothing, so React needs no real page to put it in. */
let disk: { load: () => Promise<LogState>; save: jest.Mock };
let wake: ((s: string) => void)[] = [];
jest.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, f: (s: string) => void) => {
      wake.push(f);
      return { remove: () => (wake = wake.filter((x) => x !== f)) };
    },
  },
}));
jest.mock('@/data/api', () => ({ backendConfigured: () => false }));
jest.mock('@/data/logPersistence', () => ({
  LogProblem: (jest.requireActual('@/data/db/problem') as { LogProblem: unknown }).LogProblem,
  createLogPersistence: () => ({ load: () => disk.load(), save: (s: LogState) => disk.save(s) }),
}));

// React asks the window which event it is in, and whether a frame has the focus. Neither.
Object.assign(globalThis, { window: { HTMLIFrameElement: class {} } });

interface Root {
  render: (what: unknown) => void;
  unmount: () => void;
}
const { createRoot } = jest.requireActual('react-dom/client') as { createRoot: (at: unknown) => Root };
const page = () => {
  const listens = { addEventListener: () => undefined, removeEventListener: () => undefined };
  return {
    nodeType: 1,
    tagName: 'DIV',
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    ...listens,
    ownerDocument: { nodeType: 9, ...listens },
  };
};

let log!: LogSnapshot & LogActions;
let root: Root;
const start = async () => {
  const Reader = () => {
    log = { ...useLog((s) => s), ...useLogActions() };
    return null;
  };
  root = createRoot(page());
  root.render(createElement(LogProvider, null, createElement(Reader)));
  await settled();
};
/** Longer than it waits before it saves. */
const settled = () => new Promise((r) => setTimeout(r, 500));

beforeEach(() => {
  wake = [];
  disk = { load: () => Promise.resolve(EMPTY_LOG), save: jest.fn(() => Promise.resolve()) };
});
afterEach(() => root.unmount());

const full = () =>
  new LogProblem('update', new Error('Failed to run the query', { cause: new Error('database or disk is full') }));

it.each([
  [
    'a full phone',
    full(),
    'Your log could not be updated. Nothing was lost. This iPhone is full. Free up some space and try again.',
  ],
  [
    'another reason',
    new LogProblem('open', new Error('x')),
    'Your log could not be opened. Nothing was changed. Try again, or close Telic and open it again.',
  ],
])('says what is wrong with a log that does not load: %s', async (_, error, words) => {
  disk.load = () => Promise.reject(error);
  await start();
  expect([log.ready, log.problem]).toEqual([false, words]);
});

it('takes nothing into a log that did not load, and saves nothing over it', async () => {
  disk.load = () => Promise.reject(full());
  await start();
  log.addWater(300);
  log.updateProfile({ heightCm: 180 });
  wake.forEach((f) => f('background'));
  await settled();
  // Shown now, it would be gone at the next start.
  expect(log.log).toEqual(EMPTY_LOG);
  expect(disk.save).not.toHaveBeenCalled();
});

it.each([
  ['asked again', () => log.openAgain()],
  ['the person comes back to the app', () => wake.forEach((f) => f('active'))],
])('opens once it can: %s', async (_, again) => {
  disk.load = () => Promise.reject(full());
  await start();
  disk.load = () => Promise.resolve({ ...EMPTY_LOG, profile: { ...EMPTY_LOG.profile, heightCm: 180 } });
  again();
  await settled();
  expect([log.ready, log.problem, log.log.profile.heightCm]).toEqual([true, null, 180]);
  log.addWater(300);
  await settled();
  expect(log.log.water).toHaveLength(1);
  expect(disk.save).toHaveBeenLastCalledWith(log.log);
});

it.each([
  ['a full phone', full(), 'This iPhone is full. Free up some space and keep Telic open.'],
  ['another reason', new Error('x'), 'Keep Telic open while it tries again.'],
])(
  'says that a change is not saved, and saves it by itself once it can: %s',
  async (_, error, words) => {
    await start();
    disk.save.mockImplementation(() => Promise.reject(error));
    log.addWater(300);
    await settled();
    expect(log.unsaved).toBe(`Your latest changes are not saved yet. ${words}`);
    expect(log.log.water).toHaveLength(1);

    disk.save.mockImplementation(() => Promise.resolve());
    // No further change and no leaving the app: only time passes.
    await new Promise((r) => setTimeout(r, 5200));
    expect(log.unsaved).toBeNull();
    expect(disk.save).toHaveBeenLastCalledWith(log.log);
  },
  15_000,
);
