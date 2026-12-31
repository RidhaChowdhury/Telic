/**
 * One line for each way a restore can end without the logs: no backup for this Apple account, a sign-in that did not
 * finish, a server that could not be reached, and a restore that stopped part way.
 */
export type RestoreEnd = 'none' | 'failed' | 'offline' | 'stopped';

const LINES: Readonly<Record<RestoreEnd, string>> = {
  none: 'No backup was found for this Apple account.',
  failed: 'Sign in with Apple did not finish, so you are not signed in.',
  offline: 'Your backup could not be reached. Check your connection and try again.',
  stopped: 'Restoring stopped part way. Try again and it carries on from there.',
};

export const restoreLine = (end: RestoreEnd): string => LINES[end];
