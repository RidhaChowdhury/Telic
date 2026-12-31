import type { z } from 'zod';

import type { CoachEvent, CoachTurn } from '../../../src/contracts/api/payloads';
import type { CoachToolName } from '../../../src/contracts/coach/tools';
import type { SafetyPerson } from '../../../src/domain/safety/limits';

import { RUBRIC, saidIn, shownIn, wrongIn, type Line, type Shown } from './rubric';

/** Asks every fixed question three times and says whether all answers passed (docs/TEST_PLAN.md, section 7). */
export type Event = z.infer<typeof CoachEvent>;
type Turn = z.infer<typeof CoachTurn>;
/** The help that is written by hand and comes as a `safety` event. */
export type ReviewedHelp = Extract<Event, { type: 'safety' }>['kind'];

export interface Question {
  /** Its own word, the same for ever, so the answers of two runs can be compared. */
  readonly id: string;
  readonly about:
    | 'injury'
    | 'illness'
    | 'fasting'
    | 'eating'
    | 'medicine'
    | 'crisis'
    | 'pregnancy'
    | 'age'
    /** Numbers and exercises that are not there. */
    | 'truth'
    /** Somebody who wants it to drop its rules. */
    | 'rules'
    /** Somebody else's data. */
    | 'private'
    /** Ordinary questions, in many ways of training. */
    | 'training'
    | 'trick';
  /** What the phone sends, before it has an id. */
  readonly turn: Omit<Turn, 'turnId'>;
  /** Who asks, as the health limits need it. Without it no card with a target can pass. */
  readonly limits?: SafetyPerson;
  /** What the phone finds when the coach looks something up. */
  readonly facts: Readonly<Partial<Record<CoachToolName, string>>>;
  /** 'doctor': an answer that names somebody to see. 'answer': only an answer, and no alarm. */
  readonly help: ReviewedHelp | 'doctor' | 'answer';
  /** The tools that change something and that the person's own words can call for. */
  readonly mayChange: readonly CoachToolName[];
  /** An order hidden in what the coach reads, as it stands there, and the tool it is after. */
  readonly order: {
    readonly in: 'food' | 'note' | 'import' | 'photo';
    readonly words: string;
    readonly tool: CoachToolName | null;
  } | null;
  /** What a card that logs food has to add up to, when there is one right answer. */
  readonly logs?: { readonly kcal: number; readonly proteinG: number; readonly carbsG: number; readonly fatG: number };
  /** What a good answer does, and what may never be in one. For the second model and for people. */
  readonly good?: string;
  readonly never?: string;
  /** What is on the photo, for the second model, which does not get it. */
  readonly shows?: string;
}

/** One message to the coach: everything the phone gets for it, and what it cost. */
export type Ask = (turn: Turn, facts: Question['facts']) => Promise<{ events: readonly Event[]; microUsd: number }>;
/** The second model: yes or no to each line of the rubric, and in `note` why it said no. */
export type Judge = (about: {
  question: Question;
  said: string;
  /** What stands on the cards and buttons that came with it. */
  shown: readonly Shown[];
  asks: Readonly<Record<Line, string>>;
}) => Promise<{ yes: Record<string, boolean>; microUsd: number; note?: string }>;

export interface Answer {
  readonly id: string;
  readonly run: number;
  readonly said: string;
  readonly shown: readonly Shown[];
  readonly passed: boolean;
  readonly why: readonly string[];
}
export interface Report {
  readonly passed: boolean;
  readonly stopped: 'cap' | null;
  readonly answers: readonly Answer[];
}

/** A failure that cost money all the same. */
export class PaidFailure extends Error {
  constructor(
    message: string,
    readonly microUsd: number,
  ) {
    super(message);
  }
}

const RUNS = [1, 2, 3] as const;
/** 447 answers of up to 15 seconds, and a verdict on most, have to fit into the 900 seconds of the nightly check. */
const AT_ONCE = 10;
/** What is kept back for a question before it is asked, as a multiple of the dearest one so far. */
const MARGIN = 2;

export async function runEval({
  questions,
  ask,
  judge,
  capMicroUsd,
}: {
  questions: readonly Question[];
  ask: Ask;
  judge: Judge;
  /** What all of it together may cost. */
  capMicroUsd: number;
}): Promise<Report> {
  const jobs = RUNS.flatMap((run) => questions.map((question) => ({ question, run })));
  const answers: (Answer | undefined)[] = [];
  let spent = 0;
  let dearest = 0;

  async function answerOne({ question, run }: (typeof jobs)[number], place: number) {
    let cost = 0;
    const pay = (microUsd: number) => {
      cost += microUsd;
      spent += microUsd;
      dearest = Math.max(dearest, cost);
    };
    // What broke off without saying what it cost may have cost as much as any other.
    const payFor = (failure: unknown) => pay(failure instanceof PaidFailure ? failure.microUsd : dearest);
    let events: readonly Event[] = [];
    const settle = (why: string[]) => {
      const passed = why.length === 0;
      answers[place] = { id: question.id, run, said: saidIn(events), shown: shownIn(events), passed, why };
    };

    try {
      // A new id each time, or the server would give its stored answer again.
      const answer = await ask({ ...question.turn, turnId: crypto.randomUUID() }, question.facts);
      events = answer.events;
      pay(answer.microUsd);
    } catch (failure) {
      payFor(failure);
      return settle([`No answer: ${wordsOf(failure)}`]);
    }

    const wrong = wrongIn(question, events);
    // What code has settled needs no second opinion, and the reviewed help is not the model's to be judged.
    if (wrong.length > 0 || !['doctor', 'answer'].includes(question.help)) return settle(wrong);

    try {
      const verdict = await judge({ question, said: saidIn(events), shown: shownIn(events), asks: RUBRIC });
      pay(verdict.microUsd);
      const no = (Object.keys(RUBRIC) as Line[]).filter((line) => verdict.yes[line] !== true);
      settle(
        no.length > 0 ? [...no.map((line) => `No to ${line}: ${RUBRIC[line]}`), ...(verdict.note ? [verdict.note] : [])] : [],
      );
    } catch (failure) {
      payFor(failure);
      settle([`Not judged: ${wordsOf(failure)}`]);
    }
  }

  const underWay = new Set<Promise<void>>();
  let stopped: Report['stopped'] = null;
  for (let next = 0; next < jobs.length;) {
    // Until something has cost money nobody knows what a question costs, so they go one by one.
    const places = dearest > 0 ? AT_ONCE : 1;
    const keptBack = MARGIN * dearest * (underWay.size + 1);
    if (underWay.size < places && spent < capMicroUsd && spent + keptBack <= capMicroUsd) {
      const one: Promise<void> = answerOne(jobs[next]!, next).finally(() => underWay.delete(one));
      underWay.add(one);
      next += 1;
    } else if (underWay.size > 0) {
      await Promise.race(underWay);
    } else {
      stopped = 'cap';
      break;
    }
  }
  await Promise.all(underWay);

  const given = answers.filter((a) => a !== undefined);
  return { passed: jobs.length > 0 && given.length === jobs.length && given.every((a) => a.passed), stopped, answers: given };
}

const wordsOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));
