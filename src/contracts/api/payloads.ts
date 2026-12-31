import { z } from 'zod';

import { COACH_TOOLS, type CoachToolName } from '../coach/tools';
import { DayKey, IsoTime, RecordId, ShortText, SportId, list } from '../common';
import { Consent } from '../consent';
import { CoachMemory, CoachMessage, CoachPrefs, CoachSummary, PlanChange } from '../entities/coach';
import { FoodItem, Nutrients } from '../entities/food';
import { Change } from '../sync';

// ---------- account ----------
export const DeviceNew = z
  .object({ adult: z.literal(true) })
  .meta({ id: 'DeviceNew', description: 'Sent once the age check has passed. The birth date stays on the phone' });
export const DeviceCreated = z
  .object({ token: z.string().length(64).meta({ description: 'Sent once. The server keeps only its SHA-256' }) })
  .meta({ id: 'DeviceCreated' });
export const AppleSignIn = z
  .object({
    identityToken: z.string().min(1).max(8192),
    name: z.string().max(120).nullable(),
    nonce: z.string().max(200).optional(),
  })
  .meta({ id: 'AppleSignIn' });
export const SignedIn = z.object({ account: z.string(), hasBackup: z.boolean().optional() }).meta({ id: 'SignedIn' });

const Cap = z.object({
  limit: z.number().int(),
  used: z.number().int(),
  resetsAt: IsoTime.nullable().meta({ description: 'Null for the free taste, which does not refill' }),
});
export const Me = z
  .object({
    plan: z.enum(['free', 'pro']).meta({ description: 'Pro while active, cancelled but paid for, or in billing grace' }),
    state: z.enum(['none', 'active', 'cancelled', 'billing_retry', 'expired', 'pending']),
    productId: z.string().nullable(),
    founder: z
      .boolean()
      .meta({ description: 'Subscribed before the founding date and has not stopped since: the price never goes up' }),
    nextProductId: z.string().nullable(),
    renewsAt: IsoTime.nullable(),
    endsAt: IsoTime.nullable(),
    graceEndsAt: IsoTime.nullable(),
    checkedAt: IsoTime.nullable().meta({ description: 'When RevenueCat last answered. The phone shows it when offline' }),
    signedIn: z.boolean(),
    coach: z.object({
      enabled: z.boolean().meta({ description: 'False when the coach is switched off for everyone' }),
      cap: Cap,
    }),
    photos: Cap,
    ai: z.object({ tier: z.enum(['full', 'lighter']), lighterUntil: IsoTime.nullable() }),
    consents: list(Consent, 20),
  })
  .meta({ id: 'Me' });
export const PlanOffer = z
  .object({
    foundingEndsAt: IsoTime.nullable().meta({
      description: 'Subscribe before this and the price never goes up. Null once it is over',
    }),
    messagesLeft: z.number().int().min(0),
    photosLeft: z.number().int().min(0),
  })
  .meta({
    id: 'PlanOffer',
    description:
      'By the server clock. There is one monthly and one yearly plan, for everyone. Prices always come from the App Store, never from here',
  });
/** The only things counted. A new name needs a line here, so a health value can never become one. */
export const CountName = z.enum([
  'plan_opened',
  'plan_prices_loaded',
  'plan_prices_failed',
  'plan_selected',
  'plan_buy_tapped',
  'plan_purchase_result',
  'plan_closed',
  'plan_restore_result',
  'plan_redeem_opened',
  'plan_manage_opened',
  'plan_pending_resumed',
]);
export const Counts = z
  .object({
    day: DayKey,
    counts: list(
      z.object({
        name: CountName,
        detail: z
          .string()
          .regex(/^[a-z_:]{0,40}$/)
          .meta({ description: 'Fixed words such as "coach:yearly" or "paid"' }),
        times: z.number().int().min(1).max(1000),
      }),
      60,
    ),
  })
  .meta({ id: 'Counts', description: 'Added to a total for the day. The phone that sent it is not stored' });
export const ConsentPut = z
  .object({ consents: list(Consent, 20) })
  .meta({ id: 'ConsentPut', description: 'A no also deletes what the server holds of that kind' });
export const AccountDelete = z
  .object({
    appleCode: z.string().max(2048).nullable().meta({
      description: 'Fresh authorization code from Apple, used once to end Sign in with Apple. Null when never signed in',
    }),
  })
  .meta({ id: 'AccountDelete' });

// ---------- sync ----------
export const PushRequest = z.object({ changes: list(Change, 500) }).meta({ id: 'PushRequest' });
export const PushResponse = z
  .object({
    accepted: list(z.string(), 500).meta({ description: 'Ids taken, or already held. The installed app reads only this' }),
    versions: z.record(z.string(), z.number().int()).optional(),
    stale: list(
      z.object({
        id: z.string(),
        version: z.number().int(),
        editedAt: IsoTime,
        deleted: z.boolean(),
        body: z.unknown().nullable(),
      }),
      500,
    )
      .optional()
      .meta({ description: 'Edited later elsewhere. The phone takes this copy' }),
    invalid: list(
      z.object({
        id: z.string(),
        reason: z.enum(['unknown_kind', 'too_large', 'bad_body', 'no_consent', 'unsafe']),
        field: z.string().nullable(),
      }),
      500,
    )
      .optional()
      .meta({ description: 'Never taken as it is. Not sent again until it changes' }),
  })
  .meta({ id: 'PushResponse' });
export const PullResponse = z
  .object({
    entries: list(
      z.object({
        id: z.string(),
        body: z.unknown(),
        updatedAt: IsoTime.meta({ description: 'Edit time' }),
        version: z.number().int().optional(),
      }),
      500,
    ),
    deleted: list(z.string(), 500).optional(),
    cursor: z.string().optional().meta({ description: 'Send back as `since`. Missing in the old form of the answer' }),
    more: z.boolean().optional(),
  })
  .meta({ id: 'PullResponse' });

// ---------- food ----------
export const FoodHits = z.object({ items: list(FoodItem, 50) }).meta({ id: 'FoodHits' });
export const FoodFound = z.object({ item: FoodItem }).meta({ id: 'FoodFound' });
const Picture = (max: number) => z.object({ type: z.enum(['image/jpeg', 'image/webp']), base64: z.string().max(max) });
export const PhotoRequest = z
  .object({
    photoId: RecordId.meta({ description: 'Made on the phone. Counted once, however often it is sent' }),
    image: Picture(2_000_000).meta({ description: 'Longest side 1,568 px. The phone removes the location and camera details' }),
    takenAt: IsoTime,
    localHour: z.number().int().min(0).max(23),
  })
  .meta({ id: 'PhotoRequest' });
const PhotoItem = z.object({
  item: FoodItem,
  /** The next best guess: "or dal". */
  or: FoodItem.nullable(),
  servings: z.number().min(0).max(100),
  grams: z.number().min(1).max(2000).nullable(),
  gramsLow: z.number().min(1).max(2000).nullable(),
  gramsHigh: z.number().min(1).max(2000).nullable(),
  sure: z.number().min(0).max(1),
});
/** What arrives on the photo stream, in this order. */
export const PhotoEvent = z
  .discriminatedUnion('type', [
    z
      .object({ type: z.literal('kind'), kind: z.enum(['food', 'label', 'menu']) })
      .meta({ description: 'What the photo shows, about a second in' }),
    z
      .object({ type: z.literal('item'), food: PhotoItem })
      .meta({ description: 'One food, already matched to our foods when there is a match' }),
    z.object({ type: z.literal('nothing'), why: z.enum(['no_food', 'dark', 'blurry']) }).meta({ description: 'Not counted' }),
    z.object({
      type: z.literal('done'),
      addedFat: z.enum(['none', 'tsp', 'tbsp']),
      low: Nutrients.shape.kcal,
      high: Nutrients.shape.kcal,
      left: z.number().int().meta({ description: 'Photos left in this period' }),
    }),
    z
      .object({ type: z.literal('error'), error: z.enum(['upstream', 'resting', 'server_error']), message: z.string() })
      .meta({ description: 'Not counted' }),
  ])
  .meta({ id: 'PhotoEvent' });
export const ExerciseMatchRequest = z
  .object({
    names: list(
      z.object({
        name: z.string().min(1).max(200),
        options: list(z.object({ id: z.string().max(100), name: z.string().max(200) }), 12),
      }),
      60,
    ),
  })
  .meta({
    id: 'ExerciseMatchRequest',
    description: 'Names our own matching was unsure of, each with its nearest library lifts. Never the file',
  });
export const ExerciseMatches = z
  .object({
    matches: list(z.object({ name: z.string(), id: z.string().nullable(), p: z.number().min(0).max(1).nullable() }), 60),
  })
  .meta({ id: 'ExerciseMatches' });

// ---------- coach. From coach/SPEC.md ----------
export const CoachTurn = z
  .object({
    turnId: RecordId.meta({ description: 'Made on the phone. Sent twice within 24 hours: the same answer, counted once' }),
    text: z.string().min(1).max(4000),
    image: Picture(600_000).nullable().meta({ description: 'Longest side 1,024 px, details removed' }),
    origin: z.enum(['typed', 'voice', 'chip', 'reach']),
    about: CoachMessage.shape.about,
    now: z.object({ at: IsoTime, day: DayKey, clock: z.string().max(5), zone: z.string().max(60) }),
    profile: z
      .string()
      .max(1500)
      .meta({ description: 'Sex, age, height, weight, goal, sports in order, units, what hurts, paused or not' }),
    today: z
      .string()
      .max(4000)
      .nullable()
      .meta({ description: 'Short facts for today, from the same functions Today uses. Parts switched off are left out' }),
    week: z.string().max(3000).nullable().meta({ description: 'Used only when the router says it is needed' }),
    history: list(z.object({ from: z.enum(['you', 'coach']), text: z.string().max(4000) }), 24),
    summary: CoachSummary.shape.text.nullable(),
    memories: list(CoachMemory, 30),
    prefs: CoachPrefs,
  })
  .meta({ id: 'CoachTurn' });
const toolName = z.enum(Object.keys(COACH_TOOLS) as [CoachToolName, ...CoachToolName[]]);
export const CoachResults = z
  .object({
    results: list(
      z.object({
        callId: z.string().max(100),
        ok: z.boolean(),
        content: z.string().max(16_000).meta({ description: 'What the phone found, or why it could not' }),
      }),
      8,
    ),
  })
  .meta({ id: 'CoachResults' });
const Tier = z.enum(['full', 'lighter', 'rules']);
/** What arrives on the stream. `event:` holds the same word as `type`. The app skips types it does not know. */
export const CoachEvent = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('start'), turnId: RecordId, tier: Tier }),
    z
      .object({
        type: z.literal('tool'),
        callId: z.string(),
        tool: toolName,
        label: ShortText,
        status: z.enum(['running', 'ok', 'failed']),
      })
      .meta({ description: 'A line such as "Checking the week". Our words, never the model\'s' }),
    z.object({ type: z.literal('delta'), text: z.string() }).meta({ description: 'More of the answer' }),
    z
      .object({ type: z.literal('need'), calls: list(z.object({ callId: z.string(), tool: toolName, input: z.unknown() }), 8) })
      .meta({ description: 'The stream ends after this. The phone looks each one up and posts to /results' }),
    z
      .object({ type: z.literal('card'), change: PlanChange, hold: z.boolean() })
      .meta({ description: 'A checked proposal. `hold`: press and hold to agree, because it changes the plan' }),
    z
      .object({ type: z.literal('show'), tool: toolName, input: z.unknown() })
      .meta({ description: 'A read-only card, or a button that opens a screen' }),
    z
      .object({ type: z.literal('safety'), kind: z.enum(['red_flag', 'crisis', 'eating']) })
      .meta({ description: 'The phone shows its reviewed help and drops any text of this turn' }),
    z.object({
      type: z.literal('done'),
      tier: Tier,
      stop: z.enum(['end', 'limit']),
      left: z.number().int().nullable().meta({ description: 'Free messages left. Null when paying' }),
    }),
    z
      .object({
        type: z.literal('error'),
        error: z.enum(['upstream', 'resting', 'server_error']),
        message: z.string(),
        again: z.boolean(),
      })
      .meta({ description: 'What arrived before it stays on screen' }),
  ])
  .meta({ id: 'CoachEvent' });

// ---------- webhooks ----------
export const RevenueCatHook = z
  .object({
    api_version: z.string(),
    // A TRANSFER message has no app_user_id: it names who it went from and to.
    event: z.looseObject({
      id: z.string(),
      type: z.string(),
      app_user_id: z.string().optional(),
      event_timestamp_ms: z.number(),
    }),
  })
  .meta({
    id: 'RevenueCatHook',
    description: "RevenueCat's own shape. Only these fields are read; the customer is then looked up again",
  });

// ---------- raw health files, R1.1 ----------
export const HealthFileCategory = z.enum(['heart', 'recovery', 'activity', 'cycle']);
export const HealthFile = z
  .object({
    v: z.literal(1),
    day: DayKey,
    /** Columns, not rows: `dt` is seconds since the reading before, starting at `t0`. */
    series: list(
      z.object({
        type: ShortText,
        unit: z.string().max(20),
        source: ShortText,
        t0: z.number().int(),
        dt: list(z.number().int().min(0), 90_000),
        v: list(z.number(), 90_000),
      }),
      40,
    ),
  })
  .meta({ id: 'HealthFile' });
export const HealthFileList = z
  .object({
    files: list(z.object({ category: HealthFileCategory, day: DayKey, bytes: z.number().int(), editedAt: IsoTime }), 1000),
    cursor: z.string().nullable(),
  })
  .meta({ id: 'HealthFileList' });

// ---------- recorded routes, R1.2. From run/SPEC.md ----------
export const TrackPut = z.string().meta({
  id: 'TrackPut',
  description: 'The points file, gzip. One line a second: time, latitude, longitude, height, accuracy, speed, flags',
});
export const CutLine = z.object({ line: z.string().max(20_000) }).meta({
  id: 'CutLine',
  description: 'Encoded line with everything within the chosen distance of the start and end removed by the server',
});

// ---------- Crew, R1.1; live sessions and leaderboards R1.2. From crew/SPEC.md ----------
export const CrewStat = z.enum(['training', 'sleep', 'recovery', 'heart', 'steps', 'protein']);
/** 0 off, 1 trend, 2 full. */
export const CrewLevel = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export const CrewLevels = z
  .object({ training: CrewLevel, sleep: CrewLevel, recovery: CrewLevel, heart: CrewLevel, steps: CrewLevel, protein: CrewLevel })
  .meta({ id: 'CrewLevels', description: '0 off, 1 trend, 2 full. A new friend starts at training 2, the rest 0' });
export const CrewBoard = z.enum(['effort', 'days', 'sleep', 'steps']);
/** One stat of one day, as a friend at that level gets it. A trend answer has no `full` key at all. */
export const CrewStatDay = z
  .object({ day: DayKey, stat: CrewStat, trend: ShortText.nullable(), full: z.string().max(2000).optional() })
  .meta({ id: 'CrewStatDay' });
export const CrewDayPut = z
  .object({
    version: z.number().int().min(0),
    /** Only up to the highest level anyone has. The server erases the rest. */
    stats: list(CrewStatDay.omit({ day: true }), 6),
    /** For boards and challenges. Sensors and live sessions only: nothing typed in by hand. */
    score: z
      .object({
        load: z.number().int().min(0).max(20_000),
        planned: z.number().int().min(0).max(10),
        done: z.number().int().min(0).max(10),
        onTime: z.boolean().nullable(),
        steps: z.number().int().min(0).max(60_000).nullable(),
        sessions: z.number().int().min(0).max(10),
        proteinHit: z.boolean().nullable(),
      })
      .nullable(),
  })
  .meta({ id: 'CrewDayPut' });
export const CrewPerson = z
  .object({
    personId: RecordId,
    name: ShortText,
    friend: z.boolean(),
    muted: z.boolean(),
    theySee: CrewLevels.nullable(),
    ownRule: z.boolean(),
    syncedAt: IsoTime.nullable(),
    days: list(CrewStatDay, 100),
  })
  .meta({ id: 'CrewPerson' });
const Row = z.object({
  personId: RecordId,
  name: ShortText,
  score: z.number().int().min(0).nullable(),
  place: z.number().int().nullable(),
  out: z.boolean(),
});
export const ChallengeKind = z.enum(['usual', 'show_up', 'together', 'sleep_on_time', 'steps', 'one_sport', 'protein_days']);
export const Challenge = z
  .object({
    id: RecordId,
    kind: ChallengeKind,
    hostId: RecordId,
    options: z.object({
      weeks: z.number().int().min(1).max(4),
      goal: z.number().int().nullable(),
      by: z.string().max(5).nullable(),
      sportId: SportId.nullable(),
      measure: z.enum(['usual', 'total']).nullable(),
    }),
    starts: DayKey,
    ends: DayKey,
    state: z.enum(['soon', 'live', 'closing', 'final', 'ended']),
    rows: list(Row, 20),
  })
  .meta({ id: 'Challenge', description: 'Never about weight, calories, food amounts or hours asleep' });
export const Crew = z
  .object({
    boards: list(z.object({ board: CrewBoard, week: z.string().max(8), rows: list(Row, 50) }), 4),
    challenges: list(Challenge, 10),
    people: list(CrewPerson, 50),
    everyone: CrewLevels,
    pausedAt: IsoTime.nullable(),
    invites: list(z.object({ id: RecordId, endsAt: IsoTime }), 10),
  })
  .meta({ id: 'Crew' });
export const InviteCreated = z.object({ id: RecordId, url: z.url(), endsAt: IsoTime }).meta({ id: 'InviteCreated' });
export const InviteAccept = z.object({ code: z.string().min(16).max(64), levels: CrewLevels }).meta({ id: 'InviteAccept' });
export const CrewPrefsPut = z
  .object({ paused: z.boolean(), boards: list(CrewBoard, 4), sitOutWeek: z.string().max(8).nullable(), zone: z.string().max(60) })
  .meta({ id: 'CrewPrefsPut' });
export const ChallengeNew = Challenge.pick({ id: true, kind: true, options: true, starts: true })
  .extend({ invite: list(RecordId, 19) })
  .meta({ id: 'ChallengeNew' });
export const ChallengeAct = z
  .object({ do: z.enum(['join', 'leave', 'end', 'invite', 'remove']), personId: RecordId.nullable() })
  .meta({ id: 'ChallengeAct', description: 'invite, remove and end are for the host' });
export const CrewReport = z
  .object({
    about: z.enum(['person', 'challenge', 'live']),
    id: RecordId,
    reason: z.enum(['name', 'score', 'behaviour']),
    block: z.boolean(),
  })
  .meta({ id: 'CrewReport' });
export const LiveNew = z
  .object({ friendId: RecordId, place: z.enum(['same', 'apart']), plan: z.enum(['mine', 'theirs', 'own']) })
  .meta({ id: 'LiveNew' });
export const LiveJoin = z.object({ code: z.string().min(4).max(12) }).meta({ id: 'LiveJoin' });
export const LiveTicket = z
  .object({
    liveId: RecordId,
    code: z.string().nullable(),
    ticket: z
      .string()
      .meta({ description: 'Works once, for 60 seconds. Sent as a WebSocket sub-protocol, never in the address' }),
  })
  .meta({ id: 'LiveTicket' });

const op = {
  op: RecordId.meta({ description: 'The same op twice changes nothing, so a phone may resend after a gap' }),
  at: IsoTime,
};
const lift = z.number().int().min(0).max(60);
/** What a phone sends on the live socket. The object holds turns and one clock; each phone owns its own workout record. */
export const LiveSend = z
  .discriminatedUnion('t', [
    z.object({
      t: z.literal('set'),
      ...op,
      lift,
      n: lift,
      weightKg: z.number().min(0).max(700).nullable(),
      reps: z.number().int().min(0).max(1000),
    }),
    z.object({ t: z.literal('unset'), ...op, lift, n: lift }),
    z.object({ t: z.literal('byhand'), ...op, lift, n: lift }),
    z.object({ t: z.literal('go'), ...op }),
    z.object({ t: z.literal('more'), ...op, sec: z.literal(15) }),
    z.object({ t: z.literal('move'), ...op, lift }),
    z.object({ t: z.literal('mode'), ...op, place: z.enum(['same', 'apart']), oneBar: z.boolean(), hideWeights: z.boolean() }),
    z.object({ t: z.literal('break'), ...op }),
    z.object({ t: z.literal('nod'), ...op }),
    z.object({ t: z.literal('finish'), ...op, who: z.enum(['me', 'both']) }),
    z.object({ t: z.literal('leave'), ...op }),
  ])
  .meta({ id: 'LiveSend' });
/** What it gets back: the whole state after every change, or why an op was refused. */
export const LiveGet = z
  .discriminatedUnion('t', [
    z.object({
      t: z.literal('state'),
      rev: z.number().int().min(0),
      lift,
      turn: RecordId.nullable(),
      restEndsAt: IsoTime.nullable(),
      place: z.enum(['same', 'apart']),
      oneBar: z.boolean(),
      people: list(
        z.object({
          personId: RecordId,
          here: z.enum(['here', 'no_signal', 'finished', 'left']),
          sets: list(
            z.object({ lift, n: lift, weightKg: z.number().nullable(), reps: z.number().int(), byHand: z.boolean() }),
            200,
          ),
        }),
        2,
      ),
    }),
    z.object({ t: z.literal('no'), op: RecordId, why: z.string().max(100) }),
    z.object({ t: z.literal('time'), now: IsoTime }),
  ])
  .meta({ id: 'LiveGet' });

// ---------- the public place list, LATER. From gyms/SPEC.md ----------
const reporterKey = z.string().min(32).max(64);
export const PlaceRow = z
  .object({ id: z.string(), name: z.string(), kind: ShortText, lat: z.number(), lon: z.number(), town: z.string().nullable() })
  .meta({ id: 'PlaceRow' });
export const PlaceReport = z
  .object({
    placeId: z.string().max(100),
    piece: ShortText,
    action: z.enum(['broken', 'works', 'new', 'gone', 'here']),
    day: DayKey,
    reporterKey,
  })
  .meta({ id: 'PlaceReport', description: 'No account and no time of day. The key is random and per place' });
export const PlaceReports = z
  .object({
    reports: list(
      z.object({
        placeId: z.string(),
        piece: z.string(),
        action: z.string(),
        count: z.number().int(),
        lastDay: DayKey,
        status: z.enum(['one', 'agreed']),
      }),
      5000,
    ),
  })
  .meta({ id: 'PlaceReports' });
export const PlaceForget = z.object({ reporterKeys: list(reporterKey, 200) }).meta({ id: 'PlaceForget' });
export const PlaceSuggest = z
  .object({ name: z.string().min(1).max(40), lat: z.number(), lon: z.number(), reporterKey })
  .meta({ id: 'PlaceSuggest', description: 'Gyms only, never a home, work or hotel place. Listed after 3 keys within 100 m' });
