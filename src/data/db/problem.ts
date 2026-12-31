/**
 * Why the log on this phone cannot be used now. `update`: this version could not bring it to its new form, and it is
 * still there as it was. `open`: it could not be opened or read. Neither changed anything on the phone.
 */
export class LogProblem extends Error {
  /** The phone has no space left. That is the one cause the person can do something about. */
  readonly full: boolean;

  constructor(
    readonly what: 'update' | 'open',
    cause: unknown,
  ) {
    super(`The log could not be ${what === 'update' ? 'updated' : 'opened'}`, { cause });
    this.name = 'LogProblem';
    this.full = saysFull(cause);
  }
}

/** Drizzle wraps what SQLite said, so it is somewhere down the causes. */
function saysFull(error: unknown): boolean {
  return error instanceof Error && (/disk is full/i.test(error.message) || saysFull(error.cause));
}
