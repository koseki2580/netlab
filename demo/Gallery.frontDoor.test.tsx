/* @vitest-environment jsdom */

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NETLAB_DARK_THEME, NETLAB_LIGHT_THEME } from '../src/theme';
import DemoShell from './DemoShell';
import Gallery from './Gallery';

/**
 * The demo's front door (live review): what the home page says netlab is, the
 * theme and language a first visit gets, and the gallery's heading outline.
 */

function renderGallery(props?: Parameters<typeof Gallery>[0]) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <Gallery {...props} />
    </MemoryRouter>,
  );
}

function renderLesson() {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/routing/ospf-convergence']}>
      <DemoShell title="Example" desc="Shared shell">
        <div>lesson body</div>
      </DemoShell>
    </MemoryRouter>,
  );
}

function preferColorScheme(scheme: 'dark' | 'light') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes(`prefers-color-scheme: ${scheme}`),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function preferLanguages(languages: string[]) {
  Object.defineProperty(window.navigator, 'languages', {
    configurable: true,
    get: () => languages,
  });
  Object.defineProperty(window.navigator, 'language', {
    configurable: true,
    get: () => languages[0],
  });
}

/** The pressed theme button of the gallery's toggle. */
function pressedTheme(html: string): string | undefined {
  return /data-testid="gallery-theme-(light|dark)" aria-pressed="true"/.exec(html)?.[1];
}

beforeEach(() => {
  window.localStorage.clear();
  preferColorScheme('light');
  preferLanguages(['en-US']);
});

afterEach(() => {
  window.localStorage.clear();
});

describe('TC-3340 the home page says what netlab is', () => {
  it('leads with the pitch and the library in English', () => {
    const html = renderGallery({ initialLocale: 'en' });
    const heading = /data-testid="gallery-heading"[^>]*>([^<]*)</.exec(html)?.[1];
    expect(heading).toBe('Learn networking by watching real packets move');
    expect(html).toContain('React library');
    expect(html).toContain('npm i @koseki2580/netlab');
    expect(html).toContain('href="https://www.npmjs.com/package/@koseki2580/netlab"');
    expect(html).toContain('href="https://github.com/koseki2580/netlab"');
    expect(html).toContain('href="https://github.com/koseki2580/netlab#api-reference"');
    expect(html).toContain('href="#/embed"');
    // The course stays the learner's first call to action.
    expect(html.indexOf('data-testid="gallery-course-banner"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-testid="gallery-course-banner"')).toBeLessThan(
      html.indexOf('data-testid="gallery-dev-strip"'),
    );
  });

  it('leads with the pitch in Japanese', () => {
    const html = renderGallery({ initialLocale: 'ja' });
    const heading = /data-testid="gallery-heading"[^>]*>([^<]*)</.exec(html)?.[1];
    expect(heading).toBe('パケットの動きを見て、ネットワークを学ぶ');
    expect(html).toContain('React ライブラリ');
    expect(html).toContain('npm i @koseki2580/netlab');
    expect(html).not.toContain('Demo gallery');
  });
});

describe('TC-3344 one theme default for the gallery and the lessons', () => {
  it('is dark for both when the browser prefers dark', () => {
    preferColorScheme('dark');
    expect(pressedTheme(renderGallery())).toBe('dark');
    expect(renderLesson()).toContain(`--netlab-bg-primary:${NETLAB_DARK_THEME.bgPrimary}`);
  });

  it('is light for both when the browser prefers light', () => {
    preferColorScheme('light');
    expect(pressedTheme(renderGallery())).toBe('light');
    expect(renderLesson()).toContain(`--netlab-bg-primary:${NETLAB_LIGHT_THEME.bgPrimary}`);
  });

  it('follows a stored choice over the system preference', () => {
    preferColorScheme('dark');
    window.localStorage.setItem('netlab-theme-mode', 'light');
    expect(pressedTheme(renderGallery())).toBe('light');
    expect(renderLesson()).toContain(`--netlab-bg-primary:${NETLAB_LIGHT_THEME.bgPrimary}`);
  });
});

describe('TC-3346 the browser language when none is stored', () => {
  it('opens in Japanese for a ja-JP browser', () => {
    preferLanguages(['ja-JP', 'en-US']);
    expect(renderGallery()).toContain('パケットの動きを見て');
    expect(renderLesson()).toContain('aria-label="レッスン一覧"');
  });

  it('opens in English for an en-US browser', () => {
    preferLanguages(['en-US', 'ja']);
    expect(renderGallery()).toContain('Learn networking by watching');
    expect(renderLesson()).toContain('aria-label="Browse"');
  });

  it('keeps a stored language over the browser', () => {
    preferLanguages(['ja-JP']);
    window.localStorage.setItem('netlab-locale', 'en');
    expect(renderGallery()).toContain('Learn networking by watching');
    expect(renderLesson()).toContain('aria-label="Browse"');
  });
});

describe('TC-3348 the gallery outline', () => {
  it('titles categories with h2 and cards with h3, and names the sandbox intros', () => {
    const html = renderGallery({ initialLocale: 'en' });
    expect(html).toMatch(/<h2[^>]*>Basic Topologies<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>Bits and bytes<\/h3>/);
    expect(html).toContain('Sandbox intros');
    expect(html).not.toContain('>Start here</span>');
  });
});
