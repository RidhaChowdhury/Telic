import type { z } from 'zod';

import { ERRORS, type ErrorCode } from '../../src/contracts/api/errors';

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A refusal in the shape of the contract. `message` is for logs and never holds what a person sent. */
export const refuse = (error: ErrorCode, message: string, more: { field?: string; consent?: string; resetsAt?: string } = {}) =>
  json({ error, message, requestId: crypto.randomUUID(), ...more }, ERRORS[error].status);

/** Where a shape does not fit, never what was there. */
export const fieldOf = (error: z.ZodError) => error.issues[0]?.path.map(String).join('.') || '(body)';

/** The body as text, or null when it is over the limit. Counts bytes while reading, so a huge one never fills the memory. */
export async function readText(req: Request, maxKb: number): Promise<string | null> {
  const max = maxKb * 1024;
  if (Number(req.headers.get('Content-Length') ?? 0) > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}
