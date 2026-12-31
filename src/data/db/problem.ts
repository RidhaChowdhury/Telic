/**
 * Why the log on this phone cannot be used now. `update`: this version could not bring it to its new form, and it is
 * still there as it was. `open`: it could not be opened or read. Neither changed anything on the phone.
 */
export class LogProblem extends Error {
  constructor(
    readonly what: 'update' | 'open',
    cause: unknown,
  ) {
    super(`The log could not be ${what === 'update' ? 'updated' : 'opened'}`, { cause });
    this.name = 'LogProblem';
  }
}
