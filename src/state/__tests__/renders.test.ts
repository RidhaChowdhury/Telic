import { createElement } from 'react';

import { DEFAULT_SETTINGS } from '@/domain/types';

import { LogProvider, useLog, useLogActions, type LogActions } from '../LogContext';
import { EMPTY_LOG } from '../logStore';
import { useBackup } from '../useBackup';
import { useLifting, type Lifting } from '../useLifting';
import { useToday } from '../useToday';
import { useWater } from '../useWater';

/**
 * How often each screen is drawn again for one change. Each reader asks for what a screen asks for and draws nothing.
 * With the whole log in one React state, as before, every one of them was drawn for every change.
 */
jest.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
jest.mock('@/data/api', () => ({ backendConfigured: () => false }));
jest.mock('@/data/account', () => ({}));
jest.mock('@/data/logPersistence', () => ({
  LogProblem: class {},
  createLogPersistence: () => ({ load: () => Promise.resolve(EMPTY_LOG), save: () => Promise.resolve() }),
}));
const mockHealth = { days: [], results: [], extras: { latestWeight: null, dietaryKcal: [], dietaryProteinG: [] } };
jest.mock('../HealthContext', () => ({ useHealth: () => ({ ...mockHealth, settings: DEFAULT_SETTINGS }) }));

Object.assign(globalThis, { window: { HTMLIFrameElement: class {} } });
const { createRoot } = jest.requireActual('react-dom/client') as {
  createRoot: (at: unknown) => { render: (what: unknown) => void; unmount: () => void };
};
const listens = { addEventListener: () => undefined, removeEventListener: () => undefined };
const page = {
  nodeType: 1,
  tagName: 'DIV',
  namespaceURI: 'http://www.w3.org/1999/xhtml',
  ...listens,
  ownerDocument: { nodeType: 9, ...listens },
};
const settled = () => new Promise((r) => setTimeout(r, 50));

const NOW = new Date();
let actions: LogActions;
let lifting: Lifting;
let drawn: Record<string, number> = {};

const screen = (name: string, use: () => void) => {
  const Screen = () => {
    use();
    drawn[name] = (drawn[name] ?? 0) + 1;
    return null;
  };
  return createElement(Screen, { key: name });
};

const screens = [
  screen('workout', () => {
    lifting = useLifting();
  }),
  screen('today', () => {
    useToday(null, NOW);
  }),
  screen('water', () => {
    useWater();
  }),
  screen('food', () => {
    useLog((s) => s.log.food);
  }),
  screen('you', () => {
    useLog((s) => s.log.profile);
    useBackup();
  }),
  screen('root', () => {
    actions = useLogActions();
  }),
];

let root: ReturnType<typeof createRoot>;
beforeAll(async () => {
  root = createRoot(page);
  root.render(createElement(LogProvider, null, ...screens));
  await settled();
  lifting.startEmpty();
  await settled();
  actions.putSession({
    ...lifting.session!,
    exercises: [{ name: 'Squat', sets: [{ weightKg: 100, reps: 5, done: false }] }],
  });
  await settled();
});
afterAll(() => root.unmount());

const drawnBy = async (change: () => void) => {
  drawn = {};
  change();
  await settled();
  return drawn;
};

it('draws only the screens that show a workout when a set is ticked', async () => {
  const session = lifting.session!;
  const [lift] = session.exercises;
  expect(
    await drawnBy(() => actions.putSession({ ...session, exercises: [{ ...lift!, sets: [{ ...lift!.sets[0]!, done: true }] }] })),
  ).toEqual({ workout: 1, today: 1 });
});

it('draws only the water line when a drink is added', async () => {
  expect(await drawnBy(() => actions.addWater(250))).toEqual({ water: 1 });
});

it('keeps both of two changes to a workout made before the next draw', async () => {
  lifting.update((s) => ({ ...s, title: 'Legs' }));
  lifting.update((s) => ({ ...s, notes: 'Slow on the way down' }));
  await settled();
  expect([lifting.session!.title, lifting.session!.notes]).toEqual(['Legs', 'Slow on the way down']);
});
