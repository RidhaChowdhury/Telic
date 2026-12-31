import { resolve } from 'node:path';

import { Me } from '@/contracts/api/payloads';
import { RECORDS, type BodyOf, type Kind, type RecordKind } from '@/contracts/records';
import type { BodyPart } from '@/contracts/safety';
import type { LogAction, LogState } from '@/state/logStore';

import { Phone } from '../data/app';
import { emptyD1, type TestD1 } from '../data/d1';
import { ask, stopTheClock } from '../data/server';

import { CoachLine, timePasses, type Turn } from './coach-line';
import { noStore, PretendPlan } from './coach-plan';

/**
 * The Coach tab without its drawing. The phone, its database and its network are those of ../data/app.ts, so `open` is a
 * real cold start and the yes goes to the real server code. Only the coach's answers are played, by coach-line.ts.
 *
 * From the app it uses two files. Neither may load a screen. Who has paid is played by coach-plan.ts, in the place of
 * src/state/entitlement.ts. Everything is paid for unless a test says otherwise.
 *
 * src/state/coach.ts
 *   coachChat(log)            the one chat, made once when the app starts. It gets the log as the app holds it: `current`,
 *                             `dispatch`, and `sync`, which is how a yes gets to the server
 *   crisisAt(log)             when the help for a crisis last showed, or null. S6-07 keeps the coach quiet for 72 hours after it
 *
 * src/ui/coach/text.ts
 *   chatText(state)           all the Coach tab says and offers, as ChatText below, made from `getState()`
 *
 * What a chat can do is `Chat` below. Each call resolves when nothing more happens by itself: the answer is over, broke off, or
 * the message waits. A stream is read with `fetch` of expo/fetch, which here is the pretended network too.
 */
export interface Chat {
  /** What `chatText` is made from. Its inside is the app's own. */
  getState(): ChatState;
  /** The chat comes up: from its tab with nothing, from another screen with what was looked at, or at one message. */
  open(from?: { readonly about?: Turn['about']; readonly at?: string }): Promise<void>;
  /** The answer to "Before the coach reads anything", also Turn on after a no, or to "Send photos to the coach?". */
  answer(kind: 'coach' | 'food_photo', yes: boolean): Promise<void>;
  /** Send, with these words in the field. */
  send(text: string): Promise<void>;
  /** Send, with a photo that was just taken and made small. */
  sendPhoto(image: NonNullable<Turn['image']>, text?: string): Promise<void>;
  /** The signal is back, or the app came to the front: what waits goes now. */
  sendWaiting(): Promise<void>;
  /** The button under one message: Try again, or Send for one that waited too long. */
  tryAgain(messageId: string): Promise<void>;
  /** Delete, for a message that still waits. */
  remove(messageId: string): Promise<void>;
  stop(): Promise<void>;
  /** Help, from the control that is always there. */
  openHelp(): Promise<void>;
  /** A quick change, with what is picked on its card. Resolves with the id of the card. */
  quick(change: Quick): Promise<string>;
  /** A tap on the button of a card. */
  press(changeId: string): Promise<void>;
  /** The same button held for 0.8 seconds, Can't hold, or one activation with VoiceOver. */
  hold(changeId: string): Promise<void>;
  /** Leave it. */
  leave(changeId: string): Promise<void>;
  /** The check on a card that is set, or Put back under What it changed. */
  putBack(changeId: string): Promise<void>;
  /** One of the foods a photo showed, by its place on the card. */
  tick(changeId: string, place: number, on: boolean): Promise<void>;
  /** In every message there is, newest first. */
  search(text: string): Promise<readonly { readonly id: string; readonly text: string }[]>;
  /** What Today asks about: the parts whose 7 days are over and that nobody has answered for. */
  hurtingToAsk(): readonly BodyPart[];
  /** The answer to that question. */
  stillHurts(yes: boolean): Promise<void>;
}
export type Quick =
  | { readonly kind: 'hurting'; readonly part: BodyPart }
  | { readonly kind: 'sick' }
  | { readonly kind: 'back' }
  | { readonly kind: 'travel'; readonly from: string; readonly until: string; readonly equipment: 'hotel' | 'none' }
  | { readonly kind: 'short-on-time'; readonly minutes: number };
type ChatState = object;

/** '' and null stand for nothing there. */
export interface ChatText {
  /** Under every state of the chat: that this is AI, and not a clinician. */
  readonly ai: string;
  /** The one line at the top, such as that there is no signal or that the coach is off. */
  readonly top: string;
  /** "About Recovery 62", when the chat was opened from there. */
  readonly about: string;
  /** What is asked before anything leaves the phone. */
  readonly question: {
    readonly kind: 'coach' | 'food_photo';
    readonly title: string;
    readonly lines: readonly string[];
    readonly yes: string;
    readonly no: string;
  } | null;
  /** What stands in the text field. */
  readonly field: string;
  readonly button: 'Send' | 'Stop' | '';
  /** The control that brings help with one tap. */
  readonly help: string;
  /** The quick changes that can be tapped. */
  readonly quick: readonly string[];
  /** The message the chat stands at. Null: at its end. */
  readonly at: string | null;
  /** What is loaded now, oldest first. */
  readonly messages: readonly MessageText[];
}
export interface MessageText {
  readonly id: string;
  readonly from: 'you' | 'coach' | 'system';
  readonly text: string;
  /** The small line above it: Lighter model. */
  readonly above: string;
  /** The small line below it: Waiting to send, Stopped. */
  readonly under: string;
  readonly buttons: readonly string[];
  readonly card: CardText | null;
}
export interface CardText {
  /** The id of its PlanChange. */
  readonly id: string;
  readonly title: string;
  readonly rows: readonly { readonly text: string; readonly ticked: boolean | null }[];
  readonly button: string;
  /** The check: it is set, and a tap puts it back. */
  readonly done: boolean;
  /** What just happened, such as "Press and hold" or "Couldn't move it. Nothing changed." */
  readonly said: string;
}

interface Telic {
  coachChat(log: { current(): LogState; dispatch(action: LogAction): void; sync(): Promise<void> }): Chat;
  crisisAt(log: LogState): string | null;
}
interface Texts {
  chatText(state: ChatState): ChatText;
}

type AnyRecord = { [K in Kind]: readonly [kind: K, id: string, body: BodyOf<K>] }[Kind];

/** By its place and not as "@/...", because jest looks for a file behind such a name, and S7-02 may land after this. */
const ENTITLEMENT = resolve(__dirname, '../../../src/state/entitlement.ts');

export class CoachPhone extends Phone {
  chat!: Chat;
  private texts!: Texts;
  private telic!: Telic;
  private starts = 0;
  readonly line = new CoachLine();
  /** Who has paid, and what waits for it. */
  readonly pays = new PretendPlan();
  /** Every call that left the app, for whatever address, also what never arrived. */
  readonly tried: string[] = [];

  constructor(private readonly db: TestD1) {
    super(db);
    const others = this.network.fetch;
    const reaches = async (input: string | URL | Request, init?: RequestInit) => {
      timePasses();
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      this.tried.push(`${request.method} ${pathname}`);
      if (!pathname.startsWith('/v1/coach/')) return others(request);
      if (this.network.offline) throw new TypeError('Network request failed');
      return this.line.answer(request, () => this.saidYes(request));
    };
    Object.assign(this.network, { fetch: reaches });
    globalThis.fetch = reaches as typeof fetch;
  }

  /** The real server knows of this phone's yes to the coach. */
  private async saidYes(request: Request) {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '');
    const { status, body } = await ask(this.db, 'GET', '/v1/me', undefined, token);
    return status === 200 && Me.parse(body).consents.some((c) => c.kind === 'coach' && c.granted);
  }

  /** A cold start. Whatever the app was doing before is over. */
  override async open() {
    this.starts += 1;
    const start = this.starts;
    await super.open();
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'public-key-for-tests';
    jest.isolateModules(() => {
      jest.doMock('react-native-purchases', noStore);
      jest.doMock(ENTITLEMENT, () => this.pays.module, { virtual: true });
      jest.doMock('expo/fetch', () => ({ fetch: (...asked: Parameters<typeof fetch>) => globalThis.fetch(...asked) }));
      jest.doMock('react-native', () => ({
        Platform: { OS: 'ios', select: (of: { ios?: unknown; default?: unknown }) => of.ios ?? of.default },
        AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
        Linking: { openURL: async () => undefined },
      }));
      this.texts = jest.requireActual<Texts>('@/ui/coach/text');
      this.telic = jest.requireActual<Telic>('@/state/coach');
      this.chat = this.telic.coachChat({
        current: () => this.log,
        dispatch: (action) => (start === this.starts ? this.doesAtOnce(action) : undefined),
        sync: () => this.sync(),
      });
    });
    return this;
  }

  /** What the person does in the chat, saved as the app saves it. */
  async in<T>(act: (chat: Chat) => Promise<T>): Promise<T> {
    timePasses();
    const result = await act(this.chat);
    await this.does();
    return result;
  }

  /** When the help for a crisis last showed on this phone. Read from the log alone, as after a cold start. */
  get crisisAt() {
    return this.telic.crisisAt(this.log);
  }

  /** What stands on the Coach tab now. */
  get sees(): ChatText {
    return this.texts.chatText(this.chat.getState());
  }
  get mine(): readonly MessageText[] {
    return this.sees.messages.filter((m) => m.from === 'you');
  }
  /** What the coach said in words. */
  get told(): readonly string[] {
    return this.sees.messages.filter((m) => m.from === 'coach' && m.text).map((m) => m.text);
  }
  get last(): MessageText {
    const last = this.sees.messages.at(-1);
    if (!last) throw new Error('There is nothing in the chat');
    return last;
  }
  message(text: string): MessageText {
    const found = this.sees.messages.filter((m) => m.text === text);
    if (found.length !== 1) throw new Error(`${found.length} messages say "${text}", not 1`);
    return found[0]!;
  }
  card(id: string): CardText {
    const found = this.sees.messages.flatMap((m) => (m.card?.id === id ? [m.card] : []));
    if (found.length !== 1) throw new Error(`The card ${id} is there ${found.length} times, not once`);
    return found[0]!;
  }

  /** What is in the phone's own database of this kind, in the order of its ids. */
  holds<K extends Kind>(kind: K): BodyOf<K>[] {
    return this.records(kind).flatMap((r) => (r.deleted ? [] : [r.body as BodyOf<K>]));
  }
  /** Everything but the chat itself and its cards. */
  get plan() {
    return this.records()
      .filter((r) => !r.deleted && !['change', 'coach_message', 'coach_prefs', 'coach_summary'].includes(r.kind))
      .map(({ kind, id, body }) => ({ kind, id, body }));
  }

  /** Puts these in the closed app's database, as docs/SCHEMA.md, section 5, has them, and opens it. */
  async had(...records: AnyRecord[]) {
    for (const [kind, id, body] of records) {
      const { day, at, parent }: RecordKind = RECORDS[kind];
      const column = (field?: string) => (field ? ((body as Record<string, string>)[field] ?? null) : null);
      this.database.rows(
        `INSERT INTO records (kind, id, day, at, parent, body, edited_at, deleted, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1)
         ON CONFLICT (kind, id) DO UPDATE SET day = excluded.day, body = excluded.body, edited_at = excluded.edited_at, deleted = 0
         RETURNING id`,
        kind,
        id,
        column(day),
        column(at),
        column(parent),
        JSON.stringify(body),
        new Date().toISOString(),
      );
    }
    return this.open();
  }
}

/** Every word on the Coach tab, on one line. */
export const wordsOn = (sees: ChatText) => {
  const words = (part: unknown): string[] =>
    typeof part === 'string' ? [part] : part && typeof part === 'object' ? Object.values(part).flatMap(words) : [];
  return words(sees).join(' | ');
};
/** The words of one message with its card and its buttons. */
export const wordsIn = (message: MessageText) =>
  [
    message.above,
    message.text,
    message.under,
    ...message.buttons,
    message.card?.title,
    ...(message.card?.rows ?? []).map((r) => r.text),
  ].join(' | ');

const realFetch = globalThis.fetch;
let made: CoachPhone[] = [];
/** A phone that has just been set up. Nobody has asked it anything about the coach. */
export async function newCoachPhone() {
  stopTheClock();
  const phone = new CoachPhone(emptyD1());
  made.push(phone);
  await phone.open();
  await phone.in((chat) => chat.open());
  return phone;
}
/** The same, after "Agree and turn on the coach". */
export async function withCoach() {
  const phone = await newCoachPhone();
  await phone.in((chat) => chat.answer('coach', true));
  return phone;
}
/** After each test. A call that the contract does not allow fails it. */
export function putAway() {
  const wrong = made.flatMap((phone) => phone.line.wrong);
  made = [];
  globalThis.fetch = realFetch;
  jest.useRealTimers();
  expect(wrong).toEqual([]);
}

/** Waits for something the app does while a call is still going on. */
export async function until(what: string, isSo: () => boolean) {
  for (let tries = 0; tries < 400; tries += 1) {
    if (isSo()) return;
    await new Promise((go) => setTimeout(go, 5));
  }
  throw new Error(`It never came to this: ${what}`);
}
/** Something that happens when the test says so. */
export function later() {
  let now!: () => void;
  const promise = new Promise<void>((go) => (now = go));
  return { promise, now };
}
