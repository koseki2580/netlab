/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider } from '../localeContext';
import RedistributionDemo from './RedistributionDemo';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function unmount() {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
}

afterEach(() => {
  unmount();
  window.localStorage.clear();
});

/** Open the lesson, as a page load does: whatever the browser kept is read again. */
function open(): HTMLDivElement {
  unmount();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter>
        <GalleryLocaleProvider locale="en">
          <RedistributionDemo />
        </GalleryLocaleProvider>
      </MemoryRouter>,
    ),
  );
  return host;
}

const byId = (el: ParentNode, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (el: HTMLElement | null) => {
  expect(el).not.toBeNull();
  act(() => el!.click());
};
// TC-3862 (REQ-790): a locked prediction stays locked across a reload.
describe('the redistribution lesson keeps what the learner locked (TC-3862)', () => {
  it('after a reload the answers shown stay shown and cannot be changed', () => {
    let page = open();
    click(byId(page, 'redist-ad-guess-rip-r9'));
    click(byId(page, 'redist-ad-reveal-button'));
    click(byId(page, 'redist-guess-loop'));
    click(byId(page, 'redist-reveal-button'));
    click(byId(page, 'redist-fix-tag'));
    click(byId(page, 'redist-fixguess-path-direct'));
    click(byId(page, 'redist-fixguess-reason-tag'));
    click(byId(page, 'redist-fix-apply'));
    expect(byId(page, 'redist-fix-verdict')).not.toBeNull();

    page = open();
    expect(byId(page, 'redist-ad-reveal')!.dataset.right).toBe('false');
    expect((byId(page, 'redist-ad-guess-static') as HTMLButtonElement).disabled).toBe(true);
    expect(byId(page, 'redist-ad-reveal-button')).toBeNull();
    expect(byId(page, 'redist-reveal')).not.toBeNull();
    expect(byId(page, 'redist-guess-loop')!.getAttribute('aria-checked')).toBe('true');
    expect((byId(page, 'redist-guess-long') as HTMLButtonElement).disabled).toBe(true);
    click(byId(page, 'redist-fix-tag'));
    expect(byId(page, 'redist-fix-verdict')).not.toBeNull();
    expect((byId(page, 'redist-fixguess-path-long') as HTMLButtonElement).disabled).toBe(true);
    expect(byId(page, 'redist-fixguess-path-direct')!.getAttribute('aria-checked')).toBe('true');
    expect(byId(page, 'redist-fix-apply')).toBeNull();
  });

  it('a choice not yet locked is not kept', () => {
    let page = open();
    click(byId(page, 'redist-ad-guess-static'));
    page = open();
    expect(byId(page, 'redist-ad-reveal')).toBeNull();
    expect(byId(page, 'redist-ad-guess-static')!.getAttribute('aria-checked')).toBe('false');
  });
});
