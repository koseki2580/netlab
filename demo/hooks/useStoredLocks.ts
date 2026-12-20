import { useCallback, useState } from 'react';

/**
 * The predictions a lesson has locked, kept in the browser like its challenges
 * (`netlab-locks-<lessonId>`), so a reload does not let the learner predict
 * again after the answer was shown (REQ-789, REQ-790). Drafts are not kept:
 * only what was locked.
 */
export const storedLocksKey = (lessonId: string) => `netlab-locks-${lessonId}`;

type Fields = Readonly<Record<string, unknown>>;

function readFields(lessonId: string): Fields {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(storedLocksKey(lessonId)) ?? '{}',
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Fields) : {};
  } catch {
    return {};
  }
}

/** `read` turns what was saved (any shape, maybe from an older page) into the lesson's locks. */
export function useStoredLocks<T>(
  lessonId: string,
  read: (saved: Fields) => T,
): [T, (change: (locks: T) => T) => void] {
  const [locks, setLocks] = useState<T>(() => read(readFields(lessonId)));
  const update = useCallback(
    (change: (locks: T) => T) =>
      setLocks((previous) => {
        const next = change(previous);
        try {
          window.localStorage.setItem(storedLocksKey(lessonId), JSON.stringify(next));
        } catch {
          // Storage may be unavailable (private window); the lock holds for this visit.
        }
        return next;
      }),
    [lessonId],
  );
  return [locks, update];
}

/** `value` when it is one of `allowed`, else `undefined`. */
export function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}
