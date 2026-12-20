/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Gallery from './Gallery';
import { LESSONS, lessonTagLabel } from './lessonManifest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

function openGallery(locale: 'en' | 'ja'): HTMLDivElement {
  window.localStorage.setItem('netlab-locale', locale);
  // The full catalogue, with its filters, is what a returning learner sees.
  window.localStorage.setItem('netlab-audience', 'pro');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter>
        <Gallery initialLocale={locale} />
      </MemoryRouter>,
    ),
  );
  return host;
}

const tagChips = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('[role="group"] [role="switch"]')].filter(
    (chip) => chip.closest('[role="group"]')?.getAttribute('aria-label') === 'タグ',
  );

// TC-3855 (REQ-787): every tag that is a word, not a protocol name, has Japanese.
describe('lesson tags in Japanese (TC-3855)', () => {
  it('every word tag has a Japanese label; protocol names stay as they are', () => {
    const tags = new Set(LESSONS.flatMap((lesson) => lesson.tags ?? []));
    // A word is lower case after one capital (Drill, Data center); a name is not (L3, QoS, IPv6, Wi-Fi, sFlow).
    const isWord = (tag: string) =>
      /^[A-Z][a-z]/.test(tag) && (tag.match(/[A-Z]/g) ?? []).length < 2;
    const isName = (tag: string) => !isWord(tag);
    for (const tag of tags) {
      if (isName(tag)) expect(lessonTagLabel(tag, 'ja'), tag).toBe(tag);
      else expect(lessonTagLabel(tag, 'ja'), tag).not.toBe(tag);
      expect(lessonTagLabel(tag, 'en')).toBe(tag);
    }
  });
});

// TC-3856 (REQ-787): the Japanese gallery shows the label and filters by the tag key.
describe('the Japanese gallery shows tag labels and keeps the filter key (TC-3856)', () => {
  it('cards and chips say 演習, and choosing it puts tags=Drill in the address', () => {
    vi.useFakeTimers();
    const page = openGallery('ja');
    const cardTags = [...page.querySelectorAll('[data-testid="gallery-card"] .nl-demo-card__tags')]
      .map((row) => row.textContent ?? '')
      .join(' ');
    expect(cardTags).toContain('演習');
    expect(cardTags).not.toMatch(/\b(Drill|Quiz|Protocols|Operations|Data center|Editor)\b/);

    const chip = tagChips(page).find((c) => c.textContent?.startsWith('演習'));
    expect(chip).toBeDefined();
    act(() => chip!.click());
    act(() => vi.advanceTimersByTime(200));
    expect(new URLSearchParams(window.location.search).get('tags')).toBe('Drill');
    const active = page.querySelector('[data-testid="gallery-active-filters"]');
    expect(active?.textContent).toContain('演習');
    expect(active?.textContent).not.toContain('Drill');
  });

  it('a tags=Drill address opens the Japanese gallery filtered, with the chip on', () => {
    window.history.replaceState(null, '', '/?tags=Drill');
    const page = openGallery('ja');
    const chip = tagChips(page).find((c) => c.textContent?.startsWith('演習'));
    expect(chip?.getAttribute('aria-checked')).toBe('true');
  });

  it('the English gallery keeps the English tags', () => {
    const page = openGallery('en');
    const chips = [
      ...page.querySelectorAll<HTMLElement>('[role="group"][aria-label="Tags"] [role="switch"]'),
    ];
    expect(chips.some((c) => c.textContent?.startsWith('Drill'))).toBe(true);
  });
});
