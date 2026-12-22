/** Long enough for a slow connection, short enough that it cannot hold up the rest of a load. */
export const TIMEOUT_MS = 10_000;

export interface Answer {
  readonly ok: boolean;
  readonly status: number;
  readonly text: string;
}

/** `fetch` that gives up after TIMEOUT_MS, reading the whole answer included. */
export async function timedFetch(url: string, init: RequestInit = {}): Promise<Answer> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Google took too long to answer. Try again.'));
      abort.abort();
    }, TIMEOUT_MS);
  });
  const work = (async () => {
    const res = await fetch(url, { ...init, signal: abort.signal });
    return { ok: res.ok, status: res.status, text: await res.text() };
  })();
  work.catch(() => undefined); // Aborting rejects this too, after `late` has already answered.
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
