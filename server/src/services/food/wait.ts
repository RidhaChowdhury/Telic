/**
 * The longest a call for food waits, for all its sources together. The phone gives up at 10 seconds, so the answer that
 * a source was not reached has to leave before then (FOOD-017).
 */
export const WAIT_MS = 8000;

/** `work`, unless `deadline` passes first. D1 takes no signal, so the query is left behind, not stopped. */
export const before = <T>(deadline: AbortSignal, work: Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    // Named, because a log holds an error's name and never its message.
    const late = () => reject(Object.assign(new Error('Too late'), { name: 'TooLate' }));
    if (deadline.aborted) late();
    else deadline.addEventListener('abort', late);
    work.then(resolve, reject);
  });
