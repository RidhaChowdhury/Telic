import { z } from 'zod';

import { DayKey, type Release } from '../common';
import type { ConsentKind } from '../consent';
import type { ErrorCode } from './errors';
import * as P from './payloads';

/**
 * Every endpoint, once. The Worker's router is built from this list, the app's client takes its
 * types from it, and openapi.yaml is generated from it. A route that is not here cannot exist.
 */
export interface Endpoint {
  readonly summary: string;
  readonly feature: string;
  readonly release: Release;
  /** none: anyone. device: any phone's token. person: signed in with Apple. hook: a shared secret. */
  readonly auth: 'none' | 'device' | 'person' | 'hook';
  readonly query?: z.ZodObject;
  readonly params?: z.ZodObject;
  readonly body?: z.ZodType;
  /** Body size limit in KB, checked before parsing. */
  readonly maxKb?: number;
  readonly ok: { readonly status: 200 | 201 | 202 | 204 | 101; readonly body?: z.ZodType; readonly stream?: z.ZodType; readonly says?: string };
  readonly errors: readonly ErrorCode[];
  /** Requests a minute, and what they are counted by. Approximate, per Cloudflare location. */
  readonly perMinute: { readonly limit: number; readonly by: 'address' | 'phone' | 'person' };
  readonly consent?: ConsentKind;
  /** Checked against the stored entitlement or the free taste. */
  readonly paid?: 'coach' | 'photo';
  /** What happens when it is sent twice. */
  readonly twice: string;
  /** In use by the installed app: the old request must keep working. */
  readonly inUse?: true;
}

const endpoints = <T extends Record<`${'GET' | 'POST' | 'PUT' | 'DELETE'} /v1/${string}`, Endpoint>>(e: T) => e;
const one = (name: string) => z.object({ [name]: z.string().min(1).max(100) });
const cell = z.object({ cell: z.string().regex(/^[0-9b-hjkmnp-z]{4}$/).meta({ description: 'Geohash, 4 letters: about 39 by 20 km' }) });
const fileOf = z.object({ category: P.HealthFileCategory, day: DayKey });

export const ENDPOINTS = endpoints({
  'GET /v1/health': { summary: 'Is the server up, and which version', feature: 'QUAL', release: 'R1', auth: 'none', ok: { status: 200, body: z.object({ ok: z.literal(true), version: z.string() }).meta({ id: 'Health' }) }, errors: [], perMinute: { limit: 60, by: 'address' }, twice: 'Only reads' },

  'POST /v1/devices': { summary: 'Register a phone. Called at the first thing that needs the server, never at first open', feature: 'DATA', release: 'R1', auth: 'none', body: P.DeviceNew.optional(), maxKb: 1, ok: { status: 201, body: P.DeviceCreated }, errors: ['bad_request', 'rate_limited'], perMinute: { limit: 5, by: 'address' }, twice: 'Makes a second, empty registration. Unused ones go after 30 days', inUse: true },
  'DELETE /v1/devices/current': { summary: "Sign out: end this phone's token. Data stays", feature: 'DATA', release: 'R1', auth: 'device', ok: { status: 204 }, errors: [], perMinute: { limit: 10, by: 'phone' }, twice: 'Refused the second time: the token has ended' },
  'POST /v1/auth/apple': { summary: 'Sign in with Apple and join this phone to that person', feature: 'DATA', release: 'R1', auth: 'device', body: P.AppleSignIn, maxKb: 16, ok: { status: 200, body: P.SignedIn }, errors: ['bad_request', 'upstream'], perMinute: { limit: 10, by: 'phone' }, twice: 'Same person, same answer', inUse: true },
  'GET /v1/me': { summary: 'Plan, what is left of each cap, and stored consents', feature: 'PAY', release: 'R1', auth: 'device', ok: { status: 200, body: P.Me }, errors: [], perMinute: { limit: 30, by: 'phone' }, twice: 'Only reads' },
  'DELETE /v1/me': { summary: 'Delete everything on the server, end every token and Sign in with Apple', feature: 'DATA', release: 'R1', auth: 'device', body: P.AccountDelete, maxKb: 8, ok: { status: 204 }, errors: ['bad_request', 'upstream'], perMinute: { limit: 5, by: 'phone' }, twice: 'Refused the second time: the token has ended' },
  'PUT /v1/consents': { summary: 'Store what the person said yes or no to. A no deletes that kind of data', feature: 'DATA', release: 'R1', auth: 'device', body: P.ConsentPut, maxKb: 16, ok: { status: 200, body: P.Me }, errors: ['bad_request'], perMinute: { limit: 20, by: 'phone' }, twice: 'The later answer, by its own time, counts' },

  'POST /v1/entries': { summary: 'Send changed records', feature: 'DATA', release: 'R1', auth: 'person', body: P.PushRequest, maxKb: 4096, ok: { status: 200, body: P.PushResponse }, errors: ['bad_request', 'consent_required', 'too_large'], perMinute: { limit: 60, by: 'person' }, twice: 'Same edit time, same answer, no new version', inUse: true },
  'GET /v1/entries': {
    summary: 'Read records changed since a cursor',
    feature: 'DATA',
    release: 'R1',
    auth: 'person',
    query: z.object({
      since: z.string().max(100).optional().meta({ description: 'Cursor from the last page. "0" starts from the beginning' }),
      limit: z.coerce.number().int().min(1).max(500).optional().meta({ description: 'Leave out both for the old answer: everything at once' }),
    }),
    ok: { status: 200, body: P.PullResponse },
    errors: ['bad_request'],
    perMinute: { limit: 60, by: 'person' },
    twice: 'Only reads',
    inUse: true,
  },
  'DELETE /v1/entries': { summary: 'Delete every record of one kind ("Delete some of it")', feature: 'DATA', release: 'R1', auth: 'person', query: z.object({ kind: z.string().min(1).max(40) }), ok: { status: 204 }, errors: ['bad_request'], perMinute: { limit: 10, by: 'person' }, twice: 'Nothing left to delete' },

  'GET /v1/foods/search': { summary: 'Search the food index', feature: 'FOOD', release: 'R1', auth: 'device', query: z.object({ q: z.string().min(2).max(80), limit: z.coerce.number().int().min(1).max(50).optional() }), ok: { status: 200, body: P.FoodHits }, errors: ['bad_request', 'upstream'], perMinute: { limit: 60, by: 'phone' }, twice: 'Only reads. The words are not stored with the phone' },
  'GET /v1/foods/barcode/{code}': { summary: 'Look up a barcode', feature: 'FOOD', release: 'R1', auth: 'device', params: z.object({ code: z.string().regex(/^\d{6,14}$/) }), ok: { status: 200, body: P.FoodFound }, errors: ['bad_request', 'not_found', 'upstream'], perMinute: { limit: 30, by: 'phone' }, twice: 'Only reads' },
  'POST /v1/foods/photo': { summary: 'Read a food photo. Answers as a stream', feature: 'FOOD', release: 'R1', auth: 'device', body: P.PhotoRequest, maxKb: 2100, ok: { status: 200, stream: P.PhotoEvent }, errors: ['bad_request', 'busy', 'plan_required', 'consent_required', 'too_large', 'cap_reached', 'upstream', 'resting'], perMinute: { limit: 6, by: 'person' }, consent: 'food_photo', paid: 'photo', twice: 'Counted once per photoId, and only if it gave a result' },
  'POST /v1/exercises/match': { summary: 'Match imported exercise names our own rules were unsure of', feature: 'IMP', release: 'R1', auth: 'device', body: P.ExerciseMatchRequest, maxKb: 256, ok: { status: 200, body: P.ExerciseMatches }, errors: ['bad_request', 'consent_required', 'upstream'], perMinute: { limit: 20, by: 'phone' }, consent: 'training', twice: 'Only reads' },

  'POST /v1/coach/turns': { summary: 'Send the coach a message. Answers as a stream', feature: 'COACH', release: 'R1', auth: 'device', body: P.CoachTurn, maxKb: 700, ok: { status: 200, stream: P.CoachEvent }, errors: ['bad_request', 'plan_required', 'consent_required', 'too_young', 'busy', 'too_large', 'cap_reached', 'upstream', 'resting'], perMinute: { limit: 12, by: 'person' }, consent: 'coach', paid: 'coach', twice: 'Same turnId within 24 hours: the same answer, one model run, counted once' },
  'POST /v1/coach/turns/{turnId}/results': { summary: 'Give the coach the facts it asked for. Goes on as a stream', feature: 'COACH', release: 'R1', auth: 'device', params: one('turnId'), body: P.CoachResults, maxKb: 256, ok: { status: 200, stream: P.CoachEvent }, errors: ['bad_request', 'consent_required', 'not_found', 'busy', 'too_large', 'upstream', 'resting'], perMinute: { limit: 30, by: 'person' }, consent: 'coach', twice: 'The same results again continue the same turn' },
  'POST /v1/coach/chat': { summary: 'Old stub. Always answers not_built', feature: 'COACH', release: 'R1', auth: 'device', ok: { status: 200, says: 'Never sent' }, errors: ['not_built'], perMinute: { limit: 10, by: 'phone' }, twice: 'Does nothing', inUse: true },

  'GET /v1/plan': { summary: 'Until when a buyer locks the price, and what is left of the free tries', feature: 'PAY', release: 'R1', auth: 'device', ok: { status: 200, body: P.PlanOffer }, errors: [], perMinute: { limit: 30, by: 'phone' }, twice: 'Only reads' },
  'POST /v1/plan/refresh': { summary: 'Ask RevenueCat again, right after a purchase or restore', feature: 'PAY', release: 'R1', auth: 'device', ok: { status: 200, body: P.Me }, errors: ['upstream'], perMinute: { limit: 10, by: 'person' }, twice: 'Same answer' },
  'POST /v1/webhooks/revenuecat': { summary: 'RevenueCat says a subscription changed', feature: 'PAY', release: 'R1', auth: 'hook', body: P.RevenueCatHook, maxKb: 64, ok: { status: 200, body: z.object({ ok: z.literal(true) }).meta({ id: 'Ok' }) }, errors: ['bad_request'], perMinute: { limit: 600, by: 'address' }, twice: 'Event ids are kept; a repeat is answered 200 and ignored' },
  'POST /v1/counts': { summary: 'Add to the day totals for the plan sheet', feature: 'PAY', release: 'R1', auth: 'device', body: P.Counts, maxKb: 8, ok: { status: 204 }, errors: ['bad_request'], perMinute: { limit: 10, by: 'phone' }, twice: 'Counts twice. The totals are rough on purpose' },

  'PUT /v1/health-files/{category}/{day}': { summary: 'Store one day of readings, gzip JSON', feature: 'DATA', release: 'R1.1', auth: 'person', params: fileOf, body: P.HealthFile, maxKb: 1024, ok: { status: 204 }, errors: ['bad_request', 'consent_required', 'too_large'], perMinute: { limit: 120, by: 'person' }, twice: "Replaces that day's file" },
  'GET /v1/health-files': { summary: 'Which days are stored', feature: 'DATA', release: 'R1.1', auth: 'person', query: z.object({ since: z.string().max(100).optional() }), ok: { status: 200, body: P.HealthFileList }, errors: [], perMinute: { limit: 30, by: 'person' }, twice: 'Only reads' },
  'GET /v1/health-files/{category}/{day}': { summary: "Read one day's file", feature: 'DATA', release: 'R1.1', auth: 'person', params: fileOf, ok: { status: 200, body: P.HealthFile }, errors: ['not_found'], perMinute: { limit: 120, by: 'person' }, twice: 'Only reads' },

  'PUT /v1/tracks/{sessionId}': { summary: 'Store the points of a recorded route', feature: 'RUN', release: 'R1.2', auth: 'person', params: one('sessionId'), body: P.TrackPut, maxKb: 5120, ok: { status: 204 }, errors: ['bad_request', 'consent_required', 'too_large'], perMinute: { limit: 30, by: 'person' }, consent: 'location', twice: 'Replaces the file' },
  'GET /v1/tracks/{sessionId}': { summary: 'Read your own points file', feature: 'RUN', release: 'R1.2', auth: 'person', params: one('sessionId'), ok: { status: 200, body: P.TrackPut }, errors: ['not_found'], perMinute: { limit: 60, by: 'person' }, twice: 'Only reads' },
  'DELETE /v1/tracks/{sessionId}': { summary: 'Delete the points file. Also happens when the session is deleted', feature: 'RUN', release: 'R1.2', auth: 'person', params: one('sessionId'), ok: { status: 204 }, errors: [], perMinute: { limit: 30, by: 'person' }, twice: 'Nothing left to delete' },
  'GET /v1/crew/sessions/{sessionId}/line': { summary: "A friend's route, with the start and end cut off by the server", feature: 'RUN', release: 'R1.2', auth: 'person', params: one('sessionId'), ok: { status: 200, body: P.CutLine }, errors: ['not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'Only reads' },

  'PUT /v1/devices/current/push': { summary: 'Where to send Crew notifications', feature: 'CREW', release: 'R1.1', auth: 'person', body: z.object({ token: z.string().max(400).nullable() }).meta({ id: 'PushToken' }), maxKb: 4, ok: { status: 204 }, errors: ['bad_request'], perMinute: { limit: 10, by: 'phone' }, twice: 'Same token, no change' },
  'GET /v1/crew': { summary: 'Boards, challenges, friends and what each may see. Read on opening and every 60 seconds while on screen', feature: 'CREW', release: 'R1.1', auth: 'person', ok: { status: 200, body: P.Crew }, errors: [], perMinute: { limit: 12, by: 'person' }, twice: 'Only reads. Unchanged: 304 by ETag' },
  'GET /v1/crew/as/{viewer}': { summary: 'Exactly what one friend gets, or "everyone". Feeds the preview', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('viewer'), ok: { status: 200, body: P.CrewPerson }, errors: ['not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'Only reads' },
  'PUT /v1/crew/levels/{viewer}': { summary: 'Choose what one friend sees, or "everyone" without a rule of their own', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('viewer'), body: P.CrewLevels, maxKb: 2, ok: { status: 204 }, errors: ['bad_request', 'not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'Same choice, no change' },
  'DELETE /v1/crew/levels/{viewer}': { summary: 'Same as everyone again', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('viewer'), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'No change' },
  'PUT /v1/crew/prefs': { summary: 'Pause sharing, join boards, sit a week out', feature: 'CREW', release: 'R1.1', auth: 'person', body: P.CrewPrefsPut, maxKb: 2, ok: { status: 204 }, errors: ['bad_request'], perMinute: { limit: 30, by: 'person' }, twice: 'Same choice, no change' },
  'PUT /v1/crew/days/{day}': { summary: 'Share a day. Holds only what at least one friend may see', feature: 'CREW', release: 'R1.1', auth: 'person', params: z.object({ day: DayKey }), body: P.CrewDayPut, maxKb: 16, ok: { status: 204 }, errors: ['bad_request', 'consent_required'], perMinute: { limit: 10, by: 'person' }, consent: 'crew', twice: 'Replaces that day. Refused once the week is locked' },
  'POST /v1/crew/invites': { summary: 'Make an invite that works once, for 14 days', feature: 'CREW', release: 'R1.1', auth: 'person', ok: { status: 201, body: P.InviteCreated }, errors: ['rate_limited'], perMinute: { limit: 5, by: 'person' }, twice: 'Makes a second invite' },
  'DELETE /v1/crew/invites/{id}': { summary: 'Take an invite back', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('id'), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 10, by: 'person' }, twice: 'Finds nothing the second time' },
  'POST /v1/crew/invites/accept': { summary: 'Join a friend, with what they may see set in the same step', feature: 'CREW', release: 'R1.1', auth: 'person', body: P.InviteAccept, maxKb: 2, ok: { status: 200, body: P.CrewPerson }, errors: ['bad_request', 'gone', 'consent_required'], perMinute: { limit: 5, by: 'person' }, consent: 'crew', twice: 'Says gone the second time' },
  'PUT /v1/crew/people/{personId}/mute': { summary: 'Stop or start notifications from one friend', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('personId'), body: z.object({ muted: z.boolean() }).meta({ id: 'Mute' }), maxKb: 1, ok: { status: 204 }, errors: ['bad_request', 'not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'Same choice, no change' },
  'DELETE /v1/crew/people/{personId}': { summary: 'Remove or block. Neither sees the other from now on, and nobody is told', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('personId'), query: z.object({ block: z.enum(['0', '1']).optional() }), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 10, by: 'person' }, twice: 'Finds nothing the second time' },
  'DELETE /v1/crew/blocks/{personId}': { summary: 'Unblock', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('personId'), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 10, by: 'person' }, twice: 'Finds nothing the second time' },
  'POST /v1/crew/challenges': { summary: 'Start a challenge', feature: 'CREW', release: 'R1.1', auth: 'person', body: P.ChallengeNew, maxKb: 4, ok: { status: 201, body: P.Challenge }, errors: ['bad_request', 'consent_required', 'rate_limited'], perMinute: { limit: 5, by: 'person' }, consent: 'crew', twice: 'Same id, same challenge' },
  'POST /v1/crew/challenges/{id}': { summary: 'Join, leave, invite, remove someone, or end it', feature: 'CREW', release: 'R1.1', auth: 'person', params: one('id'), body: P.ChallengeAct, maxKb: 1, ok: { status: 204 }, errors: ['bad_request', 'not_found', 'gone'], perMinute: { limit: 20, by: 'person' }, twice: 'No change' },
  'PUT /v1/crew/nods/{personId}/{day}': { summary: "Nod at a friend's day", feature: 'CREW', release: 'R1.1', auth: 'person', params: z.object({ personId: z.string().min(1).max(100), day: DayKey }), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'Same nod, no change' },
  'DELETE /v1/crew/nods/{personId}/{day}': { summary: 'Take a nod back', feature: 'CREW', release: 'R1.1', auth: 'person', params: z.object({ personId: z.string().min(1).max(100), day: DayKey }), ok: { status: 204 }, errors: ['not_found'], perMinute: { limit: 30, by: 'person' }, twice: 'No change' },
  'POST /v1/crew/reports': { summary: 'Report a name, a score or behaviour to a person at Telic', feature: 'CREW', release: 'R1.1', auth: 'person', body: P.CrewReport, maxKb: 2, ok: { status: 202, says: 'A person will read it within 24 hours' }, errors: ['bad_request', 'not_found'], perMinute: { limit: 5, by: 'person' }, twice: 'Joined to the first report' },
  'POST /v1/live': { summary: 'Start training together', feature: 'CREW', release: 'R1.2', auth: 'person', body: P.LiveNew, maxKb: 1, ok: { status: 201, body: P.LiveTicket }, errors: ['bad_request', 'not_found', 'rate_limited'], perMinute: { limit: 5, by: 'person' }, twice: 'Makes a second live session' },
  'POST /v1/live/join': { summary: 'Join with the code, or get a new ticket after a gap', feature: 'CREW', release: 'R1.2', auth: 'person', body: P.LiveJoin, maxKb: 1, ok: { status: 200, body: P.LiveTicket }, errors: ['bad_request', 'not_found', 'gone', 'rate_limited'], perMinute: { limit: 10, by: 'person' }, twice: 'A new ticket' },
  'GET /v1/live/{liveId}/socket': { summary: 'The live session, over a WebSocket', feature: 'CREW', release: 'R1.2', auth: 'person', params: one('liveId'), ok: { status: 101, says: 'Becomes a WebSocket. The phone sends LiveSend and gets LiveGet' }, errors: ['not_found', 'gone'], perMinute: { limit: 30, by: 'person' }, twice: 'Reconnects' },

  'GET /v1/places/{cell}': { summary: 'The public place list for one map square', feature: 'GYM', release: 'LATER', auth: 'none', params: cell, ok: { status: 200, body: z.array(P.PlaceRow) }, errors: ['not_found'], perMinute: { limit: 60, by: 'address' }, twice: 'Only reads' },
  'GET /v1/places/{cell}/reports': { summary: 'What people reported in that square', feature: 'GYM', release: 'LATER', auth: 'none', params: cell, ok: { status: 200, body: P.PlaceReports }, errors: [], perMinute: { limit: 60, by: 'address' }, twice: 'Only reads' },
  'POST /v1/reports': { summary: 'Report equipment as broken, working, new or gone. Never tied to a person', feature: 'GYM', release: 'LATER', auth: 'none', body: P.PlaceReport, maxKb: 4, ok: { status: 204 }, errors: ['bad_request', 'rate_limited'], perMinute: { limit: 10, by: 'address' }, twice: 'One say per key, place and piece' },
  'DELETE /v1/reports': { summary: 'Take back every report made with these keys', feature: 'GYM', release: 'LATER', auth: 'none', body: P.PlaceForget, maxKb: 16, ok: { status: 204 }, errors: ['bad_request'], perMinute: { limit: 5, by: 'address' }, twice: 'Nothing left to delete' },
  'POST /v1/places/suggest': { summary: 'Suggest a gym that is not on the list', feature: 'GYM', release: 'LATER', auth: 'none', body: P.PlaceSuggest, maxKb: 4, ok: { status: 202, says: 'Listed once enough people add it' }, errors: ['bad_request', 'rate_limited'], perMinute: { limit: 3, by: 'address' }, twice: 'One say per key' },
});

export type EndpointKey = keyof typeof ENDPOINTS;
