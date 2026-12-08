/**
 * One attempt at a level of the final test: the order its options are shown
 * in, what is kept so that leaving the page does not lose it, and the way back
 * from a lesson the test sent the learner to.
 *
 * Nothing here imports the questions, so the lesson shell can use the way back
 * without loading them.
 */
import type { ExamAnswer } from './examQuestions';

export type OptionIndex = 0 | 1 | 2 | 3;

export interface ExamAttempt {
  /** What the order of the options is derived from. */
  readonly seed: number;
  /** Whether "start" has been pressed, so the questions are shown. */
  readonly started: boolean;
  readonly answers: Readonly<Record<string, ExamAnswer>>;
  /** Whether the answers have been marked. The result is derived from them. */
  readonly marked: boolean;
  /** Whether, since this attempt was marked, a lesson it links to was opened. */
  readonly studied?: boolean;
  /**
   * The ids of the questions this attempt asks, drawn from the level's pool
   * (REQ-194). An attempt stored before the pools has none: the original ten.
   */
  readonly questionIds?: readonly string[];
  /** The ids the attempt before this one asked: a draw avoids both (REQ-194). */
  readonly earlierIds?: readonly string[];
}

export const NEW_ATTEMPT: ExamAttempt = { seed: 0, started: false, answers: {}, marked: false };

/**
 * What a marked question may show (REQ-193, REQ-196). A failed attempt shows
 * nothing about any answer: neither marks nor right options nor explanations
 * (persona run 2 copied them into the retake). A passed attempt shows all.
 */
export function reviewOf(question: { readonly passed: boolean; readonly correct: boolean }): {
  readonly marks: boolean;
  readonly rightOption: boolean;
  readonly explanation: boolean;
} {
  return {
    marks: question.passed,
    rightOption: question.passed && !question.correct,
    explanation: question.passed,
  };
}

/**
 * What the progress record keeps for a level (REQ-195, REQ-197): the questions
 * of the last two attempts, whether the last was failed, the path stops of its
 * missed questions, and which of their review lessons have been opened since.
 * It lives in the progress record, so a reload or a new tab sees it too.
 */
export interface ExamLedger {
  readonly lastIds: readonly string[];
  readonly earlierIds: readonly string[];
  readonly failed: boolean;
  readonly missedStops: readonly string[];
  readonly studiedStops: readonly string[];
}

export const EMPTY_LEDGER: ExamLedger = {
  lastIds: [],
  earlierIds: [],
  failed: false,
  missedStops: [],
  studiedStops: [],
};

/** The progress-record id of a level's ledger. */
export function ledgerId(level: number): string {
  return `exam-state:${level}`;
}

const list = (value: unknown): string[] =>
  typeof value === 'string' && value.length > 0 ? value.split(',') : [];

export function ledgerFromMetadata(
  metadata: Readonly<Record<string, string | number | boolean>> | undefined,
): ExamLedger {
  if (!metadata) return EMPTY_LEDGER;
  return {
    lastIds: list(metadata['lastIds']),
    earlierIds: list(metadata['earlierIds']),
    failed: metadata['failed'] === true,
    missedStops: list(metadata['missedStops']),
    studiedStops: list(metadata['studiedStops']),
  };
}

export function ledgerToMetadata(ledger: ExamLedger): Record<string, string | boolean> {
  return {
    record: 'exam-state',
    lastIds: ledger.lastIds.join(','),
    earlierIds: ledger.earlierIds.join(','),
    failed: ledger.failed,
    missedStops: ledger.missedStops.join(','),
    studiedStops: ledger.studiedStops.join(','),
  };
}

/** A new attempt drew `ids`: they become the last, the last become the earlier. */
export function ledgerAfterDraw(ledger: ExamLedger, ids: readonly string[]): ExamLedger {
  return { ...EMPTY_LEDGER, lastIds: [...ids], earlierIds: [...ledger.lastIds] };
}

export function ledgerAfterMarking(
  ledger: ExamLedger,
  result: { readonly passed: boolean; readonly missedStops: readonly string[] },
): ExamLedger {
  return result.passed
    ? { ...ledger, failed: false, missedStops: [], studiedStops: [] }
    : { ...ledger, failed: true, missedStops: [...new Set(result.missedStops)], studiedStops: [] };
}

export function ledgerAfterStudy(ledger: ExamLedger, stop: string): ExamLedger {
  return ledger.studiedStops.includes(stop)
    ? ledger
    : { ...ledger, studiedStops: [...ledger.studiedStops, stop] };
}

/** Whether a new attempt may begin: after a fail, once every missed topic’s lesson was opened. */
export function mayBegin(ledger: ExamLedger): boolean {
  return !ledger.failed || ledger.missedStops.every((stop) => ledger.studiedStops.includes(stop));
}

/** A small seeded generator (mulberry32): the same seed, the same numbers. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The order to show one question's four options in: original indices, in
 * displayed order. It depends only on the attempt's seed and the question's
 * place, so rendering never draws a random number.
 */
export function optionOrder(seed: number, questionIndex: number): readonly OptionIndex[] {
  const random = generator(
    Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(questionIndex + 1, 0x85ebca6b),
  );
  const order: OptionIndex[] = [0, 1, 2, 3];
  for (let last = order.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(random() * (last + 1));
    [order[last], order[pick]] = [order[pick]!, order[last]!];
  }
  return order;
}

/** A seed named in an address as `examSeed=<whole number>`; the first one found. */
export function seedFromSearch(...searches: readonly string[]): number | undefined {
  for (const search of searches) {
    const raw = new URLSearchParams(search).get('examSeed');
    if (raw !== null && /^\d{1,9}$/.test(raw)) return Number(raw);
  }
  return undefined;
}

/**
 * The seed for the next attempt. A seed named in the address is used first and
 * then counted up, so a test can fix every order; otherwise one is drawn, and
 * never the one just used.
 */
export function nextSeed(
  named: number | undefined,
  previous: number | undefined,
  random: () => number,
): number {
  if (named !== undefined) return previous === undefined ? named : previous + 1;
  const drawn = Math.floor(random() * 0x7fffffff);
  return drawn === previous ? drawn + 1 : drawn;
}

type AttemptStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function attemptKey(level: number): string {
  return `netlab-exam-attempt:${level}`;
}

/** The tab's session store, or nothing where the browser refuses one. */
export function sessionStore(): AttemptStore | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function isAnswer(value: unknown): value is ExamAnswer {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 'not-learned';
}

function isAttempt(value: unknown): value is ExamAttempt {
  if (typeof value !== 'object' || value === null) return false;
  const {
    seed,
    started,
    answers,
    marked,
    studied: visited,
    questionIds,
    earlierIds,
  } = value as Record<string, unknown>;
  return (
    (earlierIds === undefined ||
      (Array.isArray(earlierIds) && earlierIds.every((id) => typeof id === 'string'))) &&
    (questionIds === undefined ||
      (Array.isArray(questionIds) && questionIds.every((id) => typeof id === 'string'))) &&
    (visited === undefined || typeof visited === 'boolean') &&
    typeof seed === 'number' &&
    Number.isFinite(seed) &&
    typeof started === 'boolean' &&
    typeof marked === 'boolean' &&
    typeof answers === 'object' &&
    answers !== null &&
    !Array.isArray(answers) &&
    Object.values(answers).every(isAnswer)
  );
}

export function loadAttempt(store: AttemptStore | undefined, level: number): ExamAttempt | null {
  try {
    const raw = store?.getItem(attemptKey(level));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAttempt(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAttempt(
  store: AttemptStore | undefined,
  level: number,
  attempt: ExamAttempt,
): void {
  try {
    store?.setItem(attemptKey(level), JSON.stringify(attempt));
  } catch {
    /* the test still works; it just does not survive leaving the page */
  }
}

export function clearAttempt(store: AttemptStore | undefined, level: number): void {
  try {
    store?.removeItem(attemptKey(level));
  } catch {
    /* nothing was kept, so there is nothing to clear */
  }
}

/**
 * Each test level's stage, and which of that stage's tests it is (REQ-536).
 * The levels are numbered in the order they were written (`examLevels.ts`);
 * the stages own them in `stages.ts`, and TC-3303 keeps this table in step
 * with that. It lives here so the lesson shell's way back needs no stage data.
 */
const STAGE_OF_LEVEL: ReadonlyMap<number, readonly [stage: number, part: number]> = new Map([
  [5, [1, 1]],
  [6, [2, 1]],
  [7, [3, 1]],
  [1, [4, 1]],
  [2, [5, 1]],
  [3, [6, 1]],
  [4, [6, 2]],
  [8, [7, 1]],
]);

/** The address of a level of the test: its stage, and its part when the stage has two (REQ-536). */
export function examRoute(level: number): string {
  const found = STAGE_OF_LEVEL.get(level);
  if (!found) return '/course/exam';
  const [stage, part] = found;
  return part === 1 ? `/course/exam/${stage}` : `/course/exam/${stage}/${part}`;
}

/**
 * The level a test address opens: `/course/exam/<stage>[/<part>]`. The bare
 * address, and one naming no stage's test, open level 1, the stage 4 test.
 */
export function examLevelFromRoute(stage: string | undefined, part = '1'): number {
  for (const [level, [s, p]] of STAGE_OF_LEVEL) {
    if (String(s) === stage && String(p) === part) return level;
  }
  return 1;
}

/** What the test adds to a lesson's address so the lesson can offer the way back. */
export function examReturnSearch(level: number): string {
  return `?fromExam=${level}`;
}

/**
 * Where a path stop's link goes from a level's test: its lesson, on the view it
 * is about, or on the scene a missed question names.
 */
export function stopHref(
  stop: { readonly path: string; readonly query?: string },
  level: number,
  question?: { readonly reviewQuery?: string },
) {
  const query = question?.reviewQuery ?? stop.query;
  return `${stop.path}${examReturnSearch(level)}${query ? `&${query}` : ''}`;
}

/** The level of the test a lesson was opened from, if its address names one. */
export function examLevelFromSearch(search: string): number | undefined {
  const raw = new URLSearchParams(search).get('fromExam');
  if (raw === null || !/^[1-9]\d?$/.test(raw)) return undefined;
  return Number(raw);
}
