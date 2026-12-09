/**
 * What a first visit gets before the visitor has chosen anything (REQ-557,
 * REQ-558). The gallery and the lesson pages read these same defaults, so a
 * light gallery no longer opens a dark lesson, and a Japanese browser is not
 * greeted in English. A stored choice always wins over them; callers check
 * storage first.
 */

export type SiteThemeMode = 'light' | 'dark';
export type SiteLocale = 'en' | 'ja';

/** Dark when the browser prefers a dark colour scheme, otherwise light. */
export function systemThemeMode(): SiteThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Japanese when the browser's first preferred language is Japanese, otherwise English. */
export function browserLocale(): SiteLocale {
  if (typeof navigator === 'undefined') return 'en';
  const preferred = navigator.languages?.[0] ?? navigator.language ?? '';
  return /^ja\b/i.test(preferred) ? 'ja' : 'en';
}
