import { z } from 'zod';

/** Every error the server can answer with. The app decides what to say; `message` is for logs. */
export const ERRORS = {
  bad_request: { status: 400, means: 'The body or query does not match its contract. `field` says where' },
  unauthorized: { status: 401, means: 'No token, or one that has ended. The app gets a new one' },
  plan_required: { status: 402, means: 'Needs the paid plan, and the free taste is used up' },
  consent_required: { status: 403, means: 'No stored yes for this kind of data. `consent` names it' },
  too_young: { status: 403, means: 'Known to be under 18: no targets, no coach' },
  not_found: { status: 404, means: 'No such route or thing' },
  busy: { status: 409, means: 'This turn is already running' },
  gone: { status: 410, means: 'An invite was used or has ended' },
  too_large: { status: 413, means: 'Over the size limit of the endpoint' },
  unsafe: { status: 422, means: 'Refused by a safety rule, such as a target under the calorie floor' },
  rate_limited: { status: 429, means: 'Too many requests in a minute. Wait `retryAfterSec`' },
  cap_reached: { status: 429, means: 'The coach messages or photos of this period are used up. `resetsAt` says when more come' },
  server_error: { status: 500, means: 'Our fault. The request id is in the log' },
  not_built: { status: 501, means: 'Kept for old app builds' },
  upstream: { status: 502, means: 'Claude, Cloudflare AI, the food source, Apple or RevenueCat did not answer well' },
  resting: { status: 503, means: 'The daily spending limit was reached. Try later' },
} as const satisfies Record<string, { status: number; means: string }>;

export type ErrorCode = keyof typeof ERRORS;

/** `error` was a sentence in the first server; it is a code now. The installed app only reads the status. */
export const ApiError = z
  .object({
    error: z.enum(Object.keys(ERRORS) as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
    requestId: z.string(),
    field: z.string().optional(),
    consent: z.string().optional(),
    retryAfterSec: z.number().int().optional(),
    resetsAt: z.string().optional(),
  })
  .meta({ id: 'ApiError' });
