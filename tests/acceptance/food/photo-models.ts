import { DecisionRequest, type Answer, type Question } from '@/contracts/decide';

/**
 * The two models that look at a food photo, played by the test. Nothing here can see: a test says what each one answers, and
 * then looks at what the server lets through and at what it had sent.
 *
 * - The reader is the Messages API of Anthropic, POST https://api.anthropic.com/v1/messages. It answers one JSON text in the
 *   shape of docs/specs/food.md, section D, step 2, whole or as a stream, whichever the server asked for.
 * - The sorter is Clef on Workers AI, called as `env.AI.run(id, request)` with the shapes of src/contracts/decide.ts. It is
 *   asked what the photo shows, and which of our foods is the one that the reader named.
 */
export const READER = 'reader-for-tests';
export const MODEL_KEY = 'model-key-for-tests';

/** One food as the reader names it. */
export interface Named {
  readonly name: string;
  readonly search: string;
  readonly grams: number;
  readonly grams_low: number;
  readonly grams_high: number;
  readonly confidence: number;
  readonly alternatives: readonly string[];
  readonly kcal_100g: number;
  readonly protein_100g: number;
  readonly carbs_100g: number;
  readonly fat_100g: number;
}
interface Label {
  readonly name: string;
  readonly serving_text: string;
  readonly serving_g: number;
  readonly kcal: number;
  readonly protein_g: number;
  readonly carbs_g: number;
  readonly fat_g: number;
}
export interface Read {
  readonly kind: 'food' | 'label' | 'menu' | 'none';
  readonly quality: 'ok' | 'dark' | 'blurry';
  readonly added_fat: 'none' | 'tsp' | 'tbsp';
  readonly place: string;
  readonly label: Label;
  readonly items: readonly Named[];
}

/** `per100` is calories, protein, carbs and fat in 100 g. The reader is unsure by a quarter each way. */
export const named = (
  name: string,
  grams: number,
  [kcal, protein, carbs, fat]: readonly [number, number, number, number],
  more: Partial<Named> = {},
): Named => ({
  name,
  search: name.toLowerCase(),
  grams,
  grams_low: grams * 0.75,
  grams_high: grams * 1.25,
  confidence: 0.9,
  alternatives: [],
  kcal_100g: kcal,
  protein_100g: protein,
  carbs_100g: carbs,
  fat_100g: fat,
  ...more,
});

const NO_LABEL: Label = { name: '', serving_text: '', serving_g: 0, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
/** What the reader answers about a plate with these foods. */
export const plate = (items: readonly Named[], more: Partial<Read> = {}): Read => ({
  kind: 'food',
  quality: 'ok',
  added_fat: 'none',
  place: '',
  label: NO_LABEL,
  items,
  ...more,
});
export const NOTHING_THERE = plate([], { kind: 'none' });

/** What the reader does with a photo. `says` is a text that is not the form it was asked for. */
type Step =
  | { readonly read: unknown; readonly stop?: 'max_tokens' | 'refusal' }
  | { readonly says: string }
  | { readonly status: 429 | 500 | 529 }
  | { readonly never: true }
  | { readonly afterMs: number; readonly read: unknown };

interface Block {
  readonly type: string;
  readonly text?: string;
  readonly source?: { readonly type?: string; readonly media_type?: string; readonly data?: string };
}
interface Body {
  readonly model: string;
  readonly stream?: boolean;
  readonly system?: string | readonly Block[];
  readonly messages: readonly { readonly role: string; readonly content: string | readonly Block[] }[];
}
const blocks = (content: string | readonly Block[] | undefined): readonly Block[] =>
  typeof content === 'string' ? [{ type: 'text', text: content }] : (content ?? []);

/** What the server sent to the reader for one photo. */
export class ReaderRequest {
  constructor(readonly body: Body) {}
  private get blocks() {
    return [...blocks(this.body.system), ...this.body.messages.flatMap((m) => blocks(m.content))];
  }
  /** Every word the reader gets beside the photo. */
  get words(): string {
    return this.blocks.flatMap((b) => (b.text === undefined ? [] : [b.text])).join('\n');
  }
  get photos(): string[] {
    return this.blocks.flatMap((b) => (b.type === 'image' ? [b.source?.data ?? ''] : []));
  }
  /** Everything as it went over the line, without the photo. */
  get besidesThePhoto(): string {
    return this.photos.reduce((all, photo) => all.replaceAll(photo, '(photo)'), JSON.stringify(this.body));
  }
}

export class PretendReader {
  readonly asked: ReaderRequest[] = [];
  private step: Step = { read: NOTHING_THERE };
  private queue: Step[] = [];

  /** The answer to every photo from now on. */
  sees(read: Read) {
    this.does({ read });
  }
  does(step: Step) {
    this.queue = [];
    this.step = step;
  }
  /** These first, one for each time it is asked. */
  first(...steps: Step[]) {
    this.queue = steps;
  }

  async answer(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    const fail = (status: number, type: string) =>
      Response.json({ type: 'error', error: { type, message: 'Made up' } }, { status });
    if (request.method !== 'POST' || pathname !== '/v1/messages') return fail(404, 'not_found_error');
    const asked = new ReaderRequest((await request.json()) as Body);
    this.asked.push(asked);
    if (request.headers.get('x-api-key') !== MODEL_KEY) return fail(401, 'authentication_error');
    if (asked.photos.length !== 1 || !asked.photos[0]) return fail(400, 'invalid_request_error');
    const step = this.queue.shift() ?? this.step;
    if ('status' in step) return fail(step.status, step.status === 429 ? 'rate_limit_error' : 'overloaded_error');
    if ('never' in step || 'afterMs' in step) await quiet('never' in step ? null : step.afterMs, request.signal);
    const text = 'says' in step ? step.says : 'read' in step ? JSON.stringify(step.read) : '';
    const stop = 'stop' in step && step.stop ? step.stop : 'end_turn';
    return asked.body.stream ? stream(asked.body.model, text, stop) : whole(asked.body.model, text, stop);
  }
}

/** Says nothing for so long, or for good, until the one who asked hangs up. */
function quiet(ms: number | null, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    if (ms !== null) setTimeout(resolve, ms);
  });
}

const usage = { input_tokens: 2500, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const message = (model: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model, stop_sequence: null, usage });
const whole = (model: string, text: string, stop_reason: string) =>
  Response.json({ ...message(model), content: [{ type: 'text', text }], stop_reason });
function stream(model: string, text: string, stop_reason: string) {
  const half = Math.ceil(text.length / 2);
  const piece = (part: string) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } });
  const events = [
    { type: 'message_start', message: { ...message(model), content: [], stop_reason: null } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    piece(text.slice(0, half)),
    piece(text.slice(half)),
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 300 } },
    { type: 'message_stop' },
  ];
  const lines = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(lines, { headers: { 'Content-Type': 'text/event-stream' } });
}

type Shows = 'food' | 'label' | 'menu' | 'none' | 'other';

export class PretendSorter {
  /** Set it to make every decision fail. */
  trouble: 'an error' | 'never answers' | 'nonsense' | null = null;
  /** What it thinks the photo shows, and how sure it is. */
  shows: readonly [Shows, number] = ['food', 0.98];
  dark = 0.01;
  blurry = 0.01;
  /** Our foods that it takes for the one in the photo, by a part of their name. For any other it says that none is the same. */
  same: readonly string[] = [];
  /** It picks a food that it was not offered. */
  picksAnother = false;
  /** Every question that was put to it, with its name. */
  readonly questions: { readonly name: string; readonly question: Question }[] = [];
  /** Everything it was sent, as it went over the line. */
  readonly sent: string[] = [];

  private choose(offered: Readonly<Record<string, string | null>>): readonly [string, number] {
    if ('food' in offered && 'label' in offered && 'menu' in offered) return this.shows;
    if (this.picksAnother) return ['fdc:666666', 0.99];
    const found = Object.entries(offered).find(([id, says]) =>
      this.same.some((name) => `${id} ${says}`.toLowerCase().includes(name.toLowerCase())),
    );
    return found ? [found[0], 0.97] : ['none' in offered ? 'none' : 'other', 0.97];
  }

  private one(name: string, question: Question): Answer {
    if (question.type === 'choice') {
      const [choice, sure] = this.choose(question.criteria);
      return { type: 'choice', choice, probabilities: { [choice]: sure }, confidence: sure };
    }
    if (question.type === 'score') return { type: 'score', score: 0, legend: {}, probabilities: {}, confidence: 0.9 };
    return { type: 'noul', noul: name === 'dark' ? this.dark : name === 'blurry' ? this.blurry : 0.5 };
  }

  readonly binding = {
    run: async (id: string, request: unknown): Promise<unknown> => {
      this.sent.push(JSON.stringify(request));
      if (this.trouble === 'an error') throw new Error('Workers AI is down');
      if (this.trouble === 'never answers') return new Promise(() => undefined);
      if (this.trouble === 'nonsense') return { response: 'I am not sure' };
      const { model, questions } = DecisionRequest.parse(request);
      const asked = Object.entries(questions);
      this.questions.push(...asked.map(([name, question]) => ({ name, question })));
      const answers = Object.fromEntries(asked.map(([name, question]) => [name, this.one(name, question)]));
      return { model: `${id} ${model}`, answers, usage: { input_tokens: 400, output_tokens: 0 } };
    },
  };
}
