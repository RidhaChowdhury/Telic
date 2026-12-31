import { deleteEverything, type DeleteSteps } from '../deleteAll';

/** The screen's own order of work. The server's half is in tests/acceptance/data/delete-account.test.ts. */
function phone(over: Partial<DeleteSteps> = {}) {
  const did: string[] = [];
  let kept: 'started' | 'unfinished' | null = null;
  const steps: DeleteSteps = {
    me: async () => ({ signedIn: true }),
    account: async () => ({ linked: true }),
    pending: async () => kept,
    keep: async (state) => {
      kept = state;
    },
    forgetToken: async () => void did.push('forget'),
    signIn: async () => (did.push('sign in'), { linked: true }),
    code: async () => (did.push('code'), 'code-1'),
    remove: async (code) => (did.push(`remove ${code}`), 'done'),
    stopSending: () => void did.push('stop'),
    wipe: async () => void did.push('wipe'),
    ...over,
  };
  return { did, run: () => deleteEverything(steps), kept: () => kept };
}

const noSignal = async () => {
  throw new TypeError('Network request failed');
};

describe('delete everything', () => {
  it('[DATA-007] signed in: a new code from Apple, the server, then this phone', async () => {
    const p = phone();
    expect(await p.run()).toBe('deleted');
    expect(p.did).toEqual(['code', 'remove code-1', 'wipe']);
  });

  it('a phone nobody signed in on asks Apple for nothing', async () => {
    const p = phone({ me: async () => ({ signedIn: false }) });
    expect(await p.run()).toBe('deleted');
    expect(p.did).toEqual(['remove null', 'wipe']);
  });

  it('a phone the server never met is cleared, also with no signal', async () => {
    const p = phone({ me: async () => 'no_token', account: async () => null });
    expect(await p.run()).toBe('deleted');
    expect(p.did).toEqual(['wipe']);
  });

  it.each([
    ['offline', { me: noSignal }],
    ['cancelled', { code: async () => null }],
    ['refused', { remove: async () => 'refused' as const }],
  ] as const)('%s: keeps everything, on the phone and as it was', async (end, over) => {
    const p = phone(over);
    expect(await p.run()).toBe(end);
    expect(p.did).not.toContain('wipe');
    expect(p.did).not.toContain('stop');
    expect(p.kept()).toBeNull();
  });

  it('after "upstream" nothing is sent, and the next try asks Apple for another code', async () => {
    let codes = 0;
    const answers = ['unfinished', 'done'] as const;
    const sent: (string | null)[] = [];
    const p = phone({
      code: async () => `code-${++codes}`,
      remove: async (code) => answers[sent.push(code) - 1]!,
    });
    expect(await p.run()).toBe('unfinished');
    expect(p.did).toEqual(['stop']);
    expect(p.kept()).toBe('unfinished');
    expect(await p.run()).toBe('deleted');
    expect(sent).toEqual(['code-1', 'code-2']);
  });

  it('after part of it is gone, no signal does not claim that nothing was deleted', async () => {
    const p = phone({ pending: async () => 'unfinished', me: noSignal });
    expect(await p.run()).toBe('unfinished');
    expect(p.did).toEqual([]);
  });

  it('an answer that was lost: the token has ended, so it is all gone', async () => {
    const p = phone({ pending: async () => 'unfinished', me: async () => 'unknown' });
    expect(await p.run()).toBe('deleted');
    expect(p.did).toEqual(['wipe']);
  });

  it('a token the server no longer takes, and no earlier try: signs in again before anything is deleted', async () => {
    let asked = 0;
    const p = phone({ me: async () => (asked++ === 0 ? 'unknown' : { signedIn: true }) });
    expect(await p.run()).toBe('deleted');
    expect(p.did).toEqual(['forget', 'sign in', 'code', 'remove code-1', 'wipe']);
  });

  it('a phone that cannot be cleared says so', async () => {
    const p = phone({
      wipe: async () => {
        throw new Error('disk');
      },
    });
    expect(await p.run()).toBe('not_wiped');
  });
});
