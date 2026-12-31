import { createElement, type ReactNode } from 'react';

import { LogProblem } from '@/data/db/problem';

import { LogGate } from '../../ui/LogGate';
import { LogProvider, useLog } from '../LogContext';
import { EMPTY_LOG, type LogState } from '../logStore';

/**
 * The gate between the provider and the app, on a log that does not load. The drawn parts are stand-ins that note what
 * they were given, so React needs no real page to put them in.
 */
let disk: { load: () => Promise<LogState>; save: jest.Mock };
/** What is drawn now, by test id. */
const mockDrawn = new Map<string, { title?: string; text?: unknown; onPress?: () => void }>();
function MockPart(props: { testID?: string; title?: string; onPress?: () => void; children?: ReactNode }) {
  const { useLayoutEffect } = jest.requireActual('react') as typeof import('react');
  useLayoutEffect(() => {
    const id = props.testID;
    if (!id) return;
    mockDrawn.set(id, { title: props.title, text: props.children, onPress: props.onPress });
    return () => void mockDrawn.delete(id);
  });
  // Words are noted and not drawn: the page here cannot hold them.
  return typeof props.children === 'string' ? null : (props.children ?? null);
}
jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  View: (p: object) => MockPart(p),
}));
jest.mock('@/ui/kit', () => ({ Button: (p: object) => MockPart(p), Text: (p: object) => MockPart(p) }));
jest.mock('@/ui/components', () => ({ Screen: (p: object) => MockPart(p) }));
jest.mock('@/ui/theme', () => ({ space: { s: 8, m: 16 }, usePalette: () => ({ page: 'page' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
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
const settled = () => new Promise((r) => setTimeout(r, 100));

/** The height in the log, at every draw of the app behind the gate. */
let appSaw: (number | null)[];
const App = () => {
  appSaw.push(useLog((s) => s.log.profile.heightCm));
  return null;
};

let root: Root;
const start = async () => {
  root = createRoot(page());
  root.render(createElement(LogProvider, null, createElement(LogGate, null, createElement(App))));
  await settled();
};

const kept: LogState = { ...EMPTY_LOG, profile: { ...EMPTY_LOG.profile, heightCm: 180 } };

beforeEach(() => {
  mockDrawn.clear();
  appSaw = [];
  disk = { load: () => Promise.resolve(kept), save: jest.fn(() => Promise.resolve()) };
});
afterEach(() => root.unmount());

it('shows a plain page and nothing of the app while the log is being read', async () => {
  disk.load = () => new Promise(() => undefined);
  await start();
  expect([...mockDrawn.keys()]).toEqual(['log-opening']);
  expect(appSaw).toEqual([]);
});

it('says why the log does not open, and Try again opens the app on what is in it', async () => {
  disk.load = () => Promise.reject(new LogProblem('open', new Error('x')));
  await start();
  expect(mockDrawn.get('log-problem')?.text).toBe(
    'Your log could not be opened. Nothing was changed. Try again, or close Telic and open it again.',
  );
  expect(mockDrawn.get('log-try-again')?.title).toBe('Try again');
  expect(appSaw).toEqual([]);
  expect(disk.save).not.toHaveBeenCalled();

  disk.load = () => Promise.resolve(kept);
  mockDrawn.get('log-try-again')!.onPress!();
  await settled();
  expect([...mockDrawn.keys()]).toEqual([]);
  expect(appSaw.length).toBeGreaterThan(0);
  expect(new Set(appSaw)).toEqual(new Set([180]));
});

it('keeps the app and says so under it when a save does not work, until one does', async () => {
  disk.save = jest.fn(() => Promise.reject(new Error('Failed', { cause: new Error('database or disk is full') })));
  await start();
  const draws = appSaw.length;
  // The first save after the log was read.
  await new Promise((r) => setTimeout(r, 500));
  expect(mockDrawn.get('log-unsaved-words')?.text).toBe(
    'Your latest changes are not saved yet. This iPhone is full. Free up some space and keep Telic open.',
  );
  expect(mockDrawn.get('log-save-now')?.title).toBe('Save now');
  expect(appSaw.length).toBeGreaterThanOrEqual(draws);

  disk.save = jest.fn(() => Promise.resolve());
  mockDrawn.get('log-save-now')!.onPress!();
  await settled();
  expect([...mockDrawn.keys()]).toEqual([]);
  expect(disk.save).toHaveBeenCalledWith(expect.objectContaining({ profile: kept.profile }));
});
