/**
 * The steps of "Delete everything", in the one order that is safe. Nothing on this phone is touched until the server
 * said that it has deleted everything, or never had anything.
 */
export type DeleteEnd =
  | 'deleted'
  /** No answer, and nothing was touched. */
  | 'offline'
  /** Apple's sheet was closed. */
  | 'cancelled'
  /** The server said no, and nothing was touched. */
  | 'refused'
  /** Part of it may be gone on the server. Nothing is sent meanwhile, and trying again asks Apple anew. */
  | 'unfinished'
  /** The server has deleted it, and this phone could not be cleared. */
  | 'not_wiped';

export interface DeleteSteps {
  me: () => Promise<{ readonly signedIn: boolean } | 'no_token' | 'unknown'>;
  account: () => Promise<{ readonly linked: boolean } | null>;
  pending: () => Promise<'started' | 'unfinished' | null>;
  keep: (state: 'started' | 'unfinished' | null) => Promise<void>;
  forgetToken: () => Promise<void>;
  /** Sign in with Apple once more, so that the server knows this phone again. */
  signIn: () => Promise<{ readonly linked: boolean } | null>;
  /** A new one-time code from Apple. Null when the person cancels. */
  code: () => Promise<string | null>;
  remove: (code: string | null) => Promise<'done' | 'gone' | 'refused' | 'unfinished'>;
  stopSending: () => void;
  wipe: () => Promise<void>;
}

export async function deleteEverything(steps: DeleteSteps): Promise<DeleteEnd> {
  const before = await steps.pending();
  /** After a try that got part of the way, nothing may say that all is still there. */
  const untouched = (end: 'offline' | 'cancelled' | 'refused'): DeleteEnd => (before ? 'unfinished' : end);
  const wipe = async (): Promise<DeleteEnd> => {
    try {
      await steps.wipe();
      return 'deleted';
    } catch {
      return 'not_wiped';
    }
  };

  try {
    let me = await steps.me();
    if (me === 'unknown') {
      // The token ended: by an earlier try whose answer was lost, or for a reason of the server's own.
      if (before) return wipe();
      await steps.forgetToken();
      me = 'no_token';
    }
    if (me === 'no_token') {
      // A phone that never made itself known has nothing on the server.
      if (!(await steps.account())?.linked) return wipe();
      if (!(await steps.signIn())?.linked) return untouched('cancelled');
      me = await steps.me();
      if (typeof me === 'string') return untouched('refused');
    }
    const code = me.signedIn ? await steps.code() : null;
    if (me.signedIn && code === null) return untouched('cancelled');

    await steps.keep('started');
    const answer = await steps.remove(code);
    if (answer === 'done' || answer === 'gone') return wipe();
    if (answer === 'refused') {
      await steps.keep(before);
      return untouched('refused');
    }
    steps.stopSending();
    await steps.keep('unfinished');
    return 'unfinished';
  } catch {
    return untouched('offline');
  }
}
