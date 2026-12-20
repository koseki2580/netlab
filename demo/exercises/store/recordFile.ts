/**
 * The file "Download as a file" saves (REQ-676, REQ-757): the exercise record,
 * and beside it the course and tests record and the concept-check reviews, so
 * one file carries everything the learner did. A version 1 file, saved before,
 * holds the exercises alone; it still loads, and leaves the rest as it was.
 * The course step to resume at (REQ-791) is optional in version 2: a file saved
 * before it was added still loads, and leaves the step as it was.
 */

import { parseReviewState, type ReviewState } from '../../../src/learning/review';
import { EXERCISE_FILE_VERSION } from './attemptStore';
import type { SafeProgressStorage } from '../../../src/progress';
import type { ExerciseStoreState } from './types';

/** Where the course page keeps the step to resume at (`CoursePage`). */
export const COURSE_STEP_KEY = 'netlab-course-step';

/** The course step this browser resumes at; `null` when none is kept. */
export function readCourseStep(storage: SafeProgressStorage): number | null {
  const result = storage.get(COURSE_STEP_KEY);
  return result.ok && result.value !== null ? courseStepOf(Number(result.value)) : null;
}

export function writeCourseStep(storage: SafeProgressStorage, step: number): void {
  storage.set(COURSE_STEP_KEY, String(step));
}

const courseStepOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/** What a file carries besides the exercises; `null` where it carries nothing. */
export interface RecordExtras {
  /** The course and tests record, as the progress store reads it. */
  readonly progress: string | null;
  readonly review: ReviewState | null;
  /** The course step to resume at; `null` in a file saved before it was kept. */
  readonly courseStep: number | null;
}

export function recordFileJson(
  exercises: ExerciseStoreState,
  extras: {
    readonly progress: string | null;
    readonly review: ReviewState;
    readonly courseStep: number | null;
  },
): string {
  return JSON.stringify(
    {
      ...exercises,
      version: EXERCISE_FILE_VERSION,
      ...(extras.progress ? { progress: JSON.parse(extras.progress) as unknown } : {}),
      review: extras.review,
      ...(extras.courseStep !== null ? { courseStep: extras.courseStep } : {}),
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
    return { progress: null, review: null, courseStep: null };
  }
  if (!isObject(value) || value.version !== EXERCISE_FILE_VERSION) {
    return { progress: null, review: null, courseStep: null };
  }
  return {
    progress: isObject(value.progress) ? JSON.stringify(value.progress) : null,
    review: isObject(value.review) ? parseReviewState(JSON.stringify(value.review)) : null,
    courseStep: courseStepOf(value.courseStep),
  };
}
