import type { z } from 'zod';

import { PhotoRequest } from '@/contracts/api/payloads';
import type { FoodEntry, FoodItem } from '@/contracts/entities/food';
import type { FoodUnit } from '@/domain/food';
import type { LogAction, LogState } from '@/state/logStore';

import { Phone } from '../data/app';

import { base64, DETAILS, Files, jpeg } from './photo-files';
import { PhotoServer, type ServerPhone } from './photo-server';

/**
 * Food from a photo, without its drawing. The phone, its database and its cold start are those of ../data/app.ts. Below the app
 * stand pretended files and a pretended camera, and the real server code with its pretended models (photo-server.ts).
 *
 * From the app it uses three files. None of them may load a screen.
 *
 * src/state/foodPhoto.ts
 *   photoLogging(given)    made once when the app starts, from `Given` below. What it can do is `Photo` below
 *
 * src/ui/food/photo/text.ts
 *   photoText(state)       all that is said and offered about photos, as PhotoText below, made from `getState()`
 *
 * src/state/entitlement.ts (S7-02)
 *   checkPlan()            asks the server for the plan. The app does this when it opens and when it comes to the front
 *
 * The app talks with `fetch`, reads the stream with the one of expo/fetch, makes the photo small with expo-image-manipulator
 * and keeps files with File, Directory and Paths of expo-file-system. No signal is a `fetch` that throws.
 */
interface Given {
  /** The log as the app holds it, and `sync`, which is how a yes gets to the server. The same three that the coach gets. */
  readonly current: () => LogState;
  readonly dispatch: (action: LogAction) => void;
  readonly sync: () => Promise<void>;
  /** What the iPhone says about the camera, and Apple's own question. */
  readonly camera: { state(): Camera; ask(): Promise<Camera> };
  /** Calories left today, before this plate. Null without a target. */
  readonly kcalLeft: () => number | null;
}
type Camera = 'not asked' | 'on' | 'off';

export interface Taken {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  /** When it was taken, also for an older one that was chosen. */
  readonly takenAt: string;
}

/** A promise resolves when nothing more happens by itself. What returns nothing is there at once. */
interface Photo {
  getState(): object;
  /** The camera button was tapped, on search or under a + . */
  open(): Promise<void>;
  /** The shutter, or a photo was picked from the library. */
  use(photo: Taken): Promise<void>;
  /** A tap on one of `buttons`. */
  press(button: string): Promise<void>;
  /** Done, after an amount was set for the food at this place. */
  setAmount(place: number, value: number, unit: FoodUnit): void;
  /** Another food was picked for the one at this place. */
  change(place: number, item: Item): void;
  tick(place: number, on: boolean): void;
  /** Log. */
  log(): Promise<void>;
  /** Close, or a swipe back. */
  close(): void;
  /** The signal is back, the app came to the front, or Pro is on: photos that are kept are read now. */
  readWaiting(): Promise<void>;
  /** A tap on a kept photo at the top of search. */
  openWaiting(place: number): Promise<void>;
}
type Item = z.infer<typeof FoodItem>;

/** '' and null stand for nothing there. */
export interface PhotoText {
  /** The camera button in the search field, and the line beside it when it is dimmed. */
  readonly button: { readonly dimmed: boolean; readonly line: string };
  /** Kept photos at the top of search, a line for each. */
  readonly waiting: readonly string[];
  /** The camera is up, and nothing covers it. */
  readonly camera: boolean;
  readonly title: string;
  readonly lines: readonly string[];
  readonly buttons: readonly string[];
  /** What is on the plate. */
  readonly foods: readonly FoodRow[];
  /** Of the foods that are ticked. */
  readonly total: { readonly kcal: number; readonly low: number; readonly high: number } | null;
  /** Calories left today once this is logged. */
  readonly left: number | null;
  /** The button at the bottom. */
  readonly log: { readonly title: string; readonly live: boolean } | null;
  /** Where the last tap leads, away from the photo. */
  readonly goesTo: 'search' | 'scan' | 'plan' | 'settings' | '';
}
export interface FoodRow {
  readonly name: string;
  readonly amount: string;
  readonly kcal: number;
  /** Null once the person has set the amount. */
  readonly low: number | null;
  readonly high: number | null;
  readonly proteinG: number | null;
  readonly carbsG: number | null;
  readonly fatG: number | null;
  /** The wave of a guess, or the check. */
  readonly mark: 'estimate' | 'check';
  readonly ticked: boolean;
}

interface Telic {
  photoLogging(given: Given): Photo;
}
interface Texts {
  photoText(state: object): PhotoText;
}

const TELIC = 'https://telic.test';
const READ = 'POST /v1/foods/photo';
/** Stands for what can be seen in the photo, so a test can look for it anywhere. */
export const PICTURE = 'LUNCH-ON-A-BLUE-TABLE';

export class PhotoPhone extends Phone {
  photo!: Photo;
  private texts!: Texts;
  private plan!: { checkPlan(): Promise<void> };
  private starts = 0;
  private token = '';
  readonly files = new Files();
  /** What the iPhone says about the camera, what is answered to Apple's question, and how often it was asked. */
  readonly camera = { state: 'on' as Camera, answers: 'on' as Camera, asked: 0 };
  kcalLeft: number | null = 1500;
  /** Every call that left the app, also what never arrived. */
  readonly tried: string[] = [];
  /** What was sent as a photo. */
  readonly sent: unknown[] = [];
  /** The line is open, and nothing ever comes back. */
  silent = false;
  /** So many answers get lost on the way back. */
  losesAnswers = 0;

  constructor(readonly server: PhotoServer) {
    super(server.db);
    // The server's own calls go on to the pretended models. Only the app calls this address.
    const outside = globalThis.fetch;
    const reaches = async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      return new URL(request.url).origin === TELIC ? this.reaches(request) : outside(request);
    };
    Object.assign(this.network, { fetch: reaches });
    globalThis.fetch = reaches as typeof fetch;
  }

  private async reaches(request: Request): Promise<Response> {
    const call = `${request.method} ${new URL(request.url).pathname}`;
    this.tried.push(call);
    if (this.network.offline) throw new TypeError('Network request failed');
    this.token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? this.token;
    if (call === READ) this.sent.push(await request.clone().json());
    const hungUp = new Promise<never>((_, reject) =>
      request.signal.addEventListener('abort', () => reject(request.signal.reason as Error)),
    );
    if (this.silent) return hungUp;
    const answer = await Promise.race([this.server.fetch(request), hungUp]);
    if (call !== READ || this.losesAnswers === 0) return answer;
    await answer.text();
    this.losesAnswers -= 1;
    throw new TypeError('Network request failed');
  }

  /** A cold start, up to the moment search is there. */
  override async open() {
    this.starts += 1;
    const start = this.starts;
    await super.open();
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'public-key-for-tests';
    jest.isolateModules(() => {
      jest.doMock('expo/fetch', () => ({ fetch: (...asked: Parameters<typeof fetch>) => globalThis.fetch(...asked) }));
      jest.doMock('expo-file-system', () => this.files.fileSystem());
      jest.doMock('expo-image-manipulator', () => this.files.imageManipulator());
      jest.doMock('react-native', () => ({
        Platform: { OS: 'ios', select: (of: { ios?: unknown; default?: unknown }) => of.ios ?? of.default },
        AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
        Linking: { openURL: async () => undefined, openSettings: async () => undefined },
      }));
      jest.doMock('react-native-purchases', noStore);
      this.texts = jest.requireActual<Texts>('@/ui/food/photo/text');
      this.plan = jest.requireActual<{ checkPlan(): Promise<void> }>('@/state/entitlement');
      this.photo = jest.requireActual<Telic>('@/state/foodPhoto').photoLogging({
        current: () => this.log,
        dispatch: (action) => (start === this.starts ? this.doesAtOnce(action) : undefined),
        sync: () => this.sync(),
        camera: {
          state: () => this.camera.state,
          ask: async () => {
            this.camera.asked += 1;
            return (this.camera.state = this.camera.answers);
          },
        },
        kcalLeft: () => this.kcalLeft,
      });
    });
    if (this.token) await this.comesToTheFront();
    return this;
  }

  /** The app is looked at again: the plan is asked for, then what is kept is read. */
  async comesToTheFront() {
    await this.plan.checkPlan();
    await this.in((photo) => photo.readWaiting());
  }

  /** What the person does, saved as the app saves it. */
  async in(act: (photo: Photo) => Promise<void> | void) {
    await act(this.photo);
    await this.does();
  }
  press = (button: string) => {
    if (!this.sees.buttons.includes(button)) throw new Error(`There is no "${button}", only: ${this.sees.buttons.join(', ')}`);
    return this.in((photo) => photo.press(button));
  };

  /** The camera or the library gives this photo, with everything a real one says about where it was taken. */
  takes({ shows = PICTURE, takenAt = new Date().toISOString() } = {}): Taken {
    return { uri: this.files.taken(jpeg(shows)), width: 4032, height: 3024, takenAt };
  }
  /** The camera button, the shutter, and whatever comes of it. */
  async photographs(what: Parameters<PhotoPhone['takes']>[0] = {}) {
    await this.in((photo) => photo.open());
    if (!this.sees.camera) throw new Error(`The camera is not up. It says: ${wordsOn(this.sees)}`);
    await this.in((photo) => photo.use(this.takes(what)));
  }

  /** What can be seen now. */
  get sees(): PhotoText {
    return this.texts.photoText(this.photo.getState());
  }
  /** What was sent as photos, held to the contract. */
  get photosSent() {
    return this.sent.map((body) => PhotoRequest.parse(body));
  }
  /** The food in the phone's own database, in the order it was eaten. */
  get logged(): z.infer<typeof FoodEntry>[] {
    return this.records('food').flatMap((r) => (r.deleted ? [] : [r.body as z.infer<typeof FoodEntry>]));
  }
  /** This phone, for what the server is asked about it. */
  get person(): ServerPhone {
    if (!this.token) throw new Error('This phone never called the server');
    return this.server.phoneWith(this.token);
  }
  /** Where the picture still is on this phone, whole or as text, and what the photo said about where it was taken. */
  get keeps(): string[] {
    const database = JSON.stringify(this.database.dump());
    const pieces = [PICTURE, base64(new TextEncoder().encode(PICTURE.repeat(2))).slice(4, 32), ...Object.values(DETAILS)];
    return [...this.files.showing(PICTURE), ...pieces.filter((piece) => database.includes(piece))];
  }
}

/** The App Store cannot be reached here. Whoever buys does it with `server.buys`. */
function noStore() {
  // The package's own lists of codes and kinds, which have nothing of React Native in them.
  const lists = jest.requireActual<Record<string, unknown>>('@revenuecat/purchases-typescript-internal');
  const quiet = [
    'configure',
    'setLogLevel',
    'setLogHandler',
    'addCustomerInfoUpdateListener',
    'removeCustomerInfoUpdateListener',
  ];
  const answer = (name: string) =>
    quiet.includes(name) ? () => undefined : () => Promise.reject(new Error('The App Store cannot be reached'));
  return {
    ...lists,
    __esModule: true,
    default: new Proxy({}, { get: (_, name) => lists[String(name)] ?? answer(String(name)) }),
  };
}

/** Every word there is, on one line. */
export const wordsOn = (sees: PhotoText) =>
  [sees.title, ...sees.lines, sees.button.line, ...sees.buttons].filter(Boolean).join(' | ');
/** The food at this place on the plate. */
export const food = (phone: PhotoPhone, place: number): FoodRow => {
  const row = phone.sees.foods[place];
  if (!row) throw new Error(`There are ${phone.sees.foods.length} foods, and none at ${place}`);
  return row;
};

let servers: PhotoServer[] = [];
/** After each test. */
export function putAway() {
  servers.forEach((server) => server.close());
  servers = [];
}
/** A phone that has just been set up. Nobody has asked anything about photos on it. */
export async function newPhotoPhone(...how: ConstructorParameters<typeof PhotoServer>) {
  const server = new PhotoServer(...how);
  servers.push(server);
  return new PhotoPhone(server).open();
}
/** The same, after a tap on the camera button, Continue, and Close. The app has told the server, and asked it for the plan. */
export async function withPhotos(...how: ConstructorParameters<typeof PhotoServer>) {
  const phone = await newPhotoPhone(...how);
  await phone.in((photo) => photo.open());
  await phone.press('Continue');
  await phone.in((photo) => photo.close());
  await phone.sync();
  await phone.comesToTheFront();
  return phone;
}
