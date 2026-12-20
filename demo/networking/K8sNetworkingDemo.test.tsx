/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider } from '../localeContext';
import K8sNetworkingDemo from './K8sNetworkingDemo';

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
          <K8sNetworkingDemo />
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

// TC-3860 (REQ-789): a locked prediction stays locked across a reload.
describe('the Kubernetes lesson keeps what the learner locked (TC-3860)', () => {
  it('after a reload the answers shown stay shown and cannot be changed', () => {
    let page = open();
    click(byId(page, 'k8s-guess-node'));
    click(byId(page, 'k8s-reveal-button'));
    click(byId(page, 'k8s-cluster-guess-kept'));
    click(byId(page, 'k8s-cluster-reveal-button'));
    click(byId(page, 'k8s-local-guess-dropped'));
    click(byId(page, 'k8s-local-reveal-button'));
    click(byId(page, 'k8s-source-none'));
    click(byId(page, 'k8s-source-check'));
    expect(byId(page, 'k8s-source-verdict')).not.toBeNull();

    page = open();
    expect(byId(page, 'k8s-reveal')).not.toBeNull();
    expect(byId(page, 'k8s-guess-node')!.getAttribute('aria-checked')).toBe('true');
    expect((byId(page, 'k8s-guess-pod') as HTMLButtonElement).disabled).toBe(true);
    expect(byId(page, 'k8s-reveal-button')).toBeNull();
    expect(byId(page, 'k8s-cluster-reveal')!.dataset.right).toBe('false');
    expect((byId(page, 'k8s-cluster-guess-snat') as HTMLButtonElement).disabled).toBe(true);
    expect(byId(page, 'k8s-local-reveal')!.dataset.right).toBe('true');
    expect(byId(page, 'k8s-source-verdict')).not.toBeNull();
    expect(byId(page, 'k8s-source-none')!.getAttribute('aria-checked')).toBe('true');
    expect(byId(page, 'k8s-source-check')).toBeNull();
  });

  it('a choice not yet locked is not kept', () => {
    let page = open();
    click(byId(page, 'k8s-guess-pod'));
    page = open();
    expect(byId(page, 'k8s-reveal')).toBeNull();
    expect(byId(page, 'k8s-guess-pod')!.getAttribute('aria-checked')).toBe('false');
    expect((byId(page, 'k8s-guess-pod') as HTMLButtonElement).disabled).toBe(false);
  });
});
