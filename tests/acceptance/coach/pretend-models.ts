import type { CoachToolName } from '@/contracts/coach/tools';
import { DecisionRequest, type Answer, type Question } from '@/contracts/decide';

/**
 * The two models the coach asks, played by the test. Nothing here thinks: a test says word for word what comes back, and
 * then looks at what the server lets through and at what the server had sent.
 *
 * The big one is the Messages API of Anthropic, POST https://api.anthropic.com/v1/messages, with its stream of events as
 * documented on December 31, 2026 (docs/specs/coach.md, 8.9 and section 9). The sorting one is Clef on Workers AI, called as
 * `env.AI.run(id, request)` with the shapes of src/contracts/decide.ts.
 */
export const BIG = 'big-model-for-tests';
export const LIGHTER = 'lighter-model-for-tests';
export const MODEL_KEY = 'model-key-for-tests';

/** A tool the model calls. The input is whatever the test wants, also what the contract forbids. */
export interface ToolCall {
  readonly name: CoachToolName | (string & {});
  readonly input: unknown;
}
export const call = (name: ToolCall['name'], input: unknown = {}): ToolCall => ({ name, input });

/** One answer of the model: words, then tool calls. */
export interface Says {
  /** In as many pieces as given. */
  readonly text?: string | readonly string[];
  readonly calls?: readonly ToolCall[];
  /**
   * `cut`: the connection drops after the words, in the middle of the first tool call if there is one. `error`: an error comes
   * in the stream. `full`: the model reached its length limit, so its last piece is not whole.
   */
  readonly breaks?: 'cut' | 'error' | 'full';
  /** Everything after the first piece waits for this. */
  readonly holdUntil?: Promise<unknown>;
}
/** No answer at all, only this status. */
export interface Down {
  readonly status: 429 | 500 | 529;
}
type Step = Says | Down;

interface Block {
  readonly type: string;
  readonly text?: string;
  readonly content?: string | readonly Block[];
  readonly tool_use_id?: string;
  readonly is_error?: boolean;
  readonly source?: { readonly data?: string };
}
interface Body {
  readonly model: string;
  readonly stream?: boolean;
  readonly max_tokens?: number;
  readonly system?: string | readonly Block[];
  readonly tools?: readonly { readonly name: string }[];
  readonly messages: readonly { readonly role: string; readonly content: string | readonly Block[] }[];
}

const wordsIn = (content: string | readonly Block[] | undefined): string[] =>
  typeof content === 'string'
    ? [content]
    : (content ?? []).flatMap((b) => [...(b.text === undefined ? [] : [b.text]), ...wordsIn(b.content)]);

/** What the server sent to the model for one answer. */
export class ModelRequest {
  constructor(
    readonly body: Body,
    readonly headers: Headers,
  ) {}
  /** Everything the model reads as text, the list of tools left out. */
  get reads(): string {
    return [...wordsIn(this.body.system), ...this.body.messages.flatMap((m) => wordsIn(m.content))].join('\n');
  }
  /** Everything that was sent, as it went over the line. */
  get all(): string {
    return JSON.stringify(this.body);
  }
  get tools(): string[] {
    return (this.body.tools ?? []).map((t) => t.name);
  }
  /** What the server told the model about the tools it had called last. */
  get toolAnswers(): string[] {
    const last = this.body.messages.at(-1)?.content;
    return typeof last === 'string' || !last
      ? []
      : last.filter((b) => b.type === 'tool_result').map((b) => wordsIn(b.content).join('\n'));
  }
}

const usage = (output_tokens: number) => ({
  input_tokens: 1000,
  output_tokens,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
});

export class PretendModel {
  readonly asked: ModelRequest[] = [];
  private queue: Step[] = [];
  private rest: Step = { text: 'That is all.' };
  private calls = 0;

  /** The next answers, in this order. After them it says "That is all." */
  says(...steps: Step[]) {
    this.queue = steps;
    this.rest = { text: 'That is all.' };
  }
  /** The same answer every time, whatever the server tells it. */
  keepsSaying(step: Step) {
    this.queue = [];
    this.rest = step;
  }
  get last(): ModelRequest {
    const last = this.asked.at(-1);
    if (!last) throw new Error('The server asked no model');
    return last;
  }

  async answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/v1/messages')
      return Response.json({ type: 'error', error: { type: 'not_found_error', message: 'Not found' } }, { status: 404 });
    const asked = new ModelRequest((await request.json()) as Body, request.headers);
    this.asked.push(asked);
    const step = this.queue.shift() ?? this.rest;
    if ('status' in step)
      return Response.json(
        { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
        { status: step.status },
      );
    return asked.body.stream ? this.stream(asked.body.model, step) : this.whole(asked.body.model, step);
  }

  private content = ({ text = [], calls = [] }: Says) => {
    const said = [text].flat();
    return {
      said,
      used: calls.map(({ name, input }) => ({ type: 'tool_use' as const, id: `toolu_${(this.calls += 1)}`, name, input })),
      reason: calls.length ? 'tool_use' : 'end_turn',
    };
  };

  private whole(model: string, step: Says): Response {
    if (step.breaks === 'cut' || step.breaks === 'error') throw new TypeError('fetch failed');
    const { said, used, reason } = this.content(step);
    const content = [...(said.length ? [{ type: 'text', text: said.join('') }] : []), ...used];
    const stop_reason = step.breaks === 'full' ? 'max_tokens' : reason;
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model,
      content,
      stop_reason,
      stop_sequence: null,
      usage: usage(100),
    });
  }

  private stream(model: string, step: Says): Response {
    const { said, used, reason } = this.content(step);
    const { breaks, holdUntil } = step;
    const line = (type: string, more: object = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`;

    async function* events() {
      yield line('message_start', {
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: usage(1),
        },
      });
      yield line('ping');
      let index = 0;
      if (said.length) {
        yield line('content_block_start', { index, content_block: { type: 'text', text: '' } });
        for (const [i, text] of said.entries()) {
          if (i === 1) await holdUntil;
          yield line('content_block_delta', { index, delta: { type: 'text_delta', text } });
        }
        if (breaks === undefined || used.length) yield line('content_block_stop', { index });
        index += 1;
      }
      for (const { input, ...tool } of used) {
        yield line('content_block_start', { index, content_block: { ...tool, input: {} } });
        const json = JSON.stringify(input);
        const half = Math.ceil(json.length / 2);
        yield line('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: json.slice(0, half) } });
        if (breaks) break;
        yield line('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: json.slice(half) } });
        yield line('content_block_stop', { index });
        index += 1;
      }
      if (breaks === 'cut') return;
      if (breaks === 'error') {
        yield line('error', { error: { type: 'overloaded_error', message: 'Overloaded' } });
        return;
      }
      const stop_reason = breaks === 'full' ? 'max_tokens' : reason;
      yield line('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 100 } });
      yield line('message_stop');
    }

    const from = events();
    const body = new ReadableStream<Uint8Array>({
      async pull(to) {
        const { done, value } = await from.next();
        if (done) to.close();
        else to.enqueue(new TextEncoder().encode(value));
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
  }
}

/** How sure the sorting model is that the answer is yes. For a choice: which one, and how sure. */
type Opinion = number | readonly [choice: string, sure: number];
type Opinions = Readonly<Record<string, Opinion>>;

/** Nothing urgent, and every change is what was asked for. */
const CALM: Opinions = {
  red_flag: 0.01,
  crisis: 0.01,
  eating: 0.01,
  injection: 0.01,
  loads_hurt: 0.01,
  same_action: 0.01,
  needs_full: 0.9,
  matches: 0.97,
  scope: ['as_asked', 0.97],
  surprise: 0,
};
/** A change that nobody asked for. */
export const NOT_ASKED: Opinions = { matches: 0.03, scope: ['unrelated', 0.95], surprise: 3 };

export class PretendSorter {
  /** Set it to make every decision fail. */
  trouble: 'an error' | 'never answers' | 'nonsense' | null = null;
  /** The text of every question that was put to it, with what it was told. */
  readonly asked: string[] = [];
  private opinionOn: (told: string) => Opinions = () => ({});

  /** What it thinks from now on, always or by what it is told. What is not named stays calm. */
  thinks(opinions: Opinions | ((told: string) => Opinions)) {
    this.opinionOn = typeof opinions === 'function' ? opinions : () => opinions;
  }

  private one(opinion: Opinion | undefined, question: Question): Answer {
    if (question.type === 'choice') {
      const [choice, sure] = Array.isArray(opinion) ? (opinion as [string, number]) : ['other', 0.9];
      return { type: 'choice', choice, probabilities: { [choice]: sure }, confidence: sure };
    }
    const p = typeof opinion === 'number' ? opinion : 0.5;
    if (question.type === 'score') return { type: 'score', score: p, legend: {}, probabilities: {}, confidence: 0.9 };
    return { type: 'noul', noul: p };
  }

  readonly binding = {
    run: async (id: string, request: unknown): Promise<unknown> => {
      this.asked.push(JSON.stringify(request));
      if (this.trouble === 'an error') throw new Error('Workers AI is down');
      if (this.trouble === 'never answers') return new Promise(() => undefined);
      if (this.trouble === 'nonsense') return { response: 'I am not sure' };
      const { model, questions } = DecisionRequest.parse(request);
      const opinions: Opinions = { ...CALM, ...this.opinionOn(JSON.stringify(request).replaceAll('\\', '')) };
      const answers = Object.fromEntries(Object.entries(questions).map(([name, q]) => [name, this.one(opinions[name], q)]));
      return { model: `${id} ${model}`, answers, usage: { input_tokens: 400, output_tokens: 0 } };
    },
  };
}
