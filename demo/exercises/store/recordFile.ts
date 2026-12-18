/**
 * The file "Download as a file" saves (REQ-676, REQ-757): the exercise record,
 * and beside it the course and tests record and the concept-check reviews, so
 * one file carries everything the learner did. A version 1 file, saved before,
 * holds the exercises alone; it still loads, and leaves the rest as it was.
 */

import { parseReviewState, type ReviewState } from '../../../src/learning/review';
import { EXERCISE_FILE_VERSION } from './attemptStore';
import type { ExerciseStoreState } from './types';

/** What a file carries besides the exercises; `null` where it carries nothing. */
export interface RecordExtras {
  /** The course and tests record, as the progress store reads it. */
  readonly progress: string | null;
  readonly review: ReviewState | null;
}

export function recordFileJson(
  exercises: ExerciseStoreState,
  extras: { readonly progress: string | null; readonly review: ReviewState },
): string {
  return JSON.stringify(
    {
      ...exercises,
      version: EXERCISE_FILE_VERSION,
      ...(extras.progress ? { progress: JSON.parse(extras.progress) as unknown } : {}),
      review: extras.review,
    },
    null,
    2,
  );
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The course, tests and reviews in a saved file. Nothing for a version 1 file or one that cannot be read. */
export function recordExtras(text: string): RecordExtras {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { progress: null, review: null };
  }
  if (!isObject(value) || value.version !== EXERCISE_FILE_VERSION) {
    return { progress: null, review: null };
  }
  return {
    progress: isObject(value.progress) ? JSON.stringify(value.progress) : null,
    review: isObject(value.review) ? parseReviewState(JSON.stringify(value.review)) : null,
  };
}
