import { EXAM_LEVELS } from '../../course/examLevels';
import { DEMO_COPY_JA } from '../../galleryJa';
import { LESSONS, type Lesson } from '../../lessonManifest';
import type { Localised } from '../model/types';

/**
 * What a lesson is called, from its path. The final test already names its
 * lessons in both languages; the gallery's own titles cover the rest.
 */
export function lessonTitle(path: string): Localised {
  for (const level of EXAM_LEVELS) {
    const stop = level.path.find((candidate) => candidate.path === path);
    if (stop) return stop.title;
  }
  const lesson = (LESSONS as readonly Lesson[]).find((entry) => entry.path === path);
  return {
    en: lesson?.title.en ?? 'Lesson',
    ja: DEMO_COPY_JA[path]?.title ?? lesson?.title.ja ?? 'レッスン',
  };
}
