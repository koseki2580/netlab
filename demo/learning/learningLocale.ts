import { browserLocale } from '../sitePreferences';

/**
 * The drill demo pages honor the same persisted locale as the gallery's
 * settings popover (`netlab-locale`), so switching the gallery to 日本語
 * carries into the learning panels. With nothing stored, the browser's
 * language decides (REQ-558).
 */
export function readLearningLocale(): 'en' | 'ja' {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem('netlab-locale');
    if (stored === 'ja' || stored === 'en') return stored;
  } catch {
    // Storage is optional; fall through to the browser's language.
  }
  return browserLocale();
}
