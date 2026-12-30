import { rowOf, rowsOf, wordsOf } from './person';

/** Signing in from You. The names are explained in person.ts. The question before it is DATA-002, in .maestro/accept/backup.yml. */
describe('signed out', () => {
  it('[AVA-001] Sign in with Apple is offered, with what it is for', () => {
    const row = rowOf('signin');
    expect(row.title).toBe('Sign in with Apple');
    expect(row.line).toMatch(/\bback(ing)? up\b/i);
    expect(row.needs).toBe('');
  });

  it('[AVA-001] it opens the question about backup, which names what is kept before anything is sent', () => {
    expect(rowOf('signin').opens).toBe('/consent/backup');
  });
});

describe('signed in', () => {
  it('[AVA-001] says so, and does not offer to sign in again', () => {
    const row = rowOf('signin', {}, { signedIn: true });
    expect(wordsOf(row)).toMatch(/\bsigned in\b/i);
    expect(wordsOf(row)).not.toMatch(/\bsign in\b/i);
  });

  it('[AVA-001] opens Account', () => {
    expect(rowOf('signin', {}, { signedIn: true }).opens).toBe('/settings/account');
  });
});

describe('without signal', () => {
  it('[AVA-001] signing in is dimmed and says why, and is the only row that is', () => {
    const waiting = rowsOf({}, { signal: false }).filter((row) => row.needs !== '');
    expect(waiting.map((row) => [row.id, row.needs])).toEqual([['signin', 'Needs signal']]);
  });

  it('[AVA-001] nothing is dimmed for somebody who is signed in', () => {
    expect(rowsOf({}, { signal: false, signedIn: true }).filter((row) => row.needs !== '')).toEqual([]);
  });

  it('[AVA-001] every row is still there, in its place', () => {
    const places = (signal: boolean) => rowsOf({}, { signal }).map(({ id, title, opens }) => ({ id, title, opens }));
    expect(places(false)).toEqual(places(true));
  });
});
