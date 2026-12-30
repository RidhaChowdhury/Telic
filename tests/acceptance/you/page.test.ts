import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { appTexts } from '../safety/app-text';
import { EVERYBODY, rowsOf, rowOf, wordsOf } from './person';

/** What stands on You, for anybody. The names are explained in person.ts. */
const PARTS = ['goal', 'sports', 'signin', 'settings'];
/** Drawn too. Whether they are there yet depends on the screens they open. */
const SHORTCUTS = ['places', 'health'];
const PHONES = [
  { signal: true, signedIn: false },
  { signal: true, signedIn: true },
  { signal: false, signedIn: false },
  { signal: false, signedIn: true },
];
/** Every row anybody can be shown. */
const everyRow = () => EVERYBODY.flatMap(([, over]) => PHONES.flatMap((phone) => rowsOf(over, phone)));

/** The address of every screen in the app: src/app/lift/summary/[id].tsx is /lift/summary/[id]. */
const SCREENS = readdirSync(join(__dirname, '../../../src/app'), { recursive: true, encoding: 'utf8' })
  .map((file) => `/${file.replaceAll('\\', '/')}`)
  .filter((file) => /\/[^_+/][^/]*\.tsx$/.test(file))
  .map(
    (file) =>
      file
        .replace(/\.tsx$/, '')
        .replace(/\/\([^)]+\)/g, '')
        .replace(/\/index$/, '') || '/',
  );
const isScreen = (address: string) =>
  SCREENS.some((screen) => new RegExp(`^${screen.replace(/\[[^\]]+\]/g, '[^/]+')}$`).test(address));

describe('for somebody who', () => {
  it.each(EVERYBODY)('[AVA-001] %s: the goal, the sports, sign-in and Settings show, each once', (_, over) => {
    for (const phone of PHONES) {
      const ids = rowsOf(over, phone).map((row) => row.id);
      expect(ids.filter((id) => PARTS.includes(id)).sort()).toEqual([...PARTS].sort());
    }
  });

  it.each(EVERYBODY)('[AVA-001] %s: the goal comes first, then the sports, then sign-in', (_, over) => {
    const ids = rowsOf(over).map((row) => row.id);
    expect(ids.filter((id) => ['goal', 'sports', 'signin'].includes(id))).toEqual(['goal', 'sports', 'signin']);
  });

  it.each(EVERYBODY)('[AVA-001] %s: every row says something, and nothing as it is stored', (_, over) => {
    for (const phone of PHONES)
      for (const row of rowsOf(over, phone)) {
        expect(row.title.trim()).not.toBe('');
        expect(wordsOf(row)).not.toMatch(/_|\b(null|undefined|NaN|custom:)|\d{4}-\d{2}-\d{2}/);
      }
  });
});

describe('the figure of a later release', () => {
  it('[AVA-001] has no row, and nothing else is on the page', () => {
    const others = everyRow().filter((row) => ![...PARTS, ...SHORTCUTS].includes(row.id));
    expect(others.map((row) => row.id)).toEqual([]);
  });

  it('[AVA-001] is not spoken of or promised by any row', () => {
    const words = everyRow().map(wordsOf);
    expect(words.filter((text) => /\b(figure|avatar|3d|soon)\b/i.test(text))).toEqual([]);
  });

  it('[AVA-001] is in no text of the page', () => {
    const onYou = appTexts().filter(({ at }) => /^src\/(ui\/you\/|app\/\(tabs\)\/you\.tsx)/.test(at));
    expect(onYou.length).toBeGreaterThan(0);
    expect(onYou.filter(({ text }) => /\b(figure|avatar|coming soon)\b/i.test(text))).toEqual([]);
  });
});

describe('where a row leads', () => {
  it('[AVA-001] every row opens a screen that exists', () => {
    const dead = everyRow().filter(({ opens }) => !isScreen(opens.split(/[?#]/)[0] ?? ''));
    expect(dead.map(({ id, opens }) => `${id} opens ${opens}`)).toEqual([]);
  });

  it('[AVA-001] Settings is called Settings and opens the hub', () => {
    expect(rowOf('settings')).toMatchObject({ title: 'Settings', opens: '/settings' });
  });

  it.each(EVERYBODY)('[AVA-001] the goal opens goal setup for somebody who %s', (_, over) => {
    expect(rowOf('goal', over).opens).toBe('/goal');
  });
});
