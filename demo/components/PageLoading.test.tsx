/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { PageLoading } from './PageLoading';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

function show(): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<PageLoading />));
  const status = host.querySelector('[role="status"]');
  if (!(status instanceof HTMLElement)) throw new Error('no status element');
  return status;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.localStorage.clear();
});

describe('PageLoading', () => {
  // TC-3352
  it('tells the learner, in English by default, that the page is loading', () => {
    const status = show();
    expect(status.textContent).toBe('Loading the page…');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  // TC-3352
  it('says it in Japanese when the learner chose Japanese', () => {
    window.localStorage.setItem('netlab-locale', 'ja');
    expect(show().textContent).toBe('ページを読み込んでいます…');
  });
});
