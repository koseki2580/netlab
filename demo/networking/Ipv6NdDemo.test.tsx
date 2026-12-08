/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider, type GalleryLocale } from '../localeContext';
import Ipv6NdDemo from './Ipv6NdDemo';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.localStorage.clear();
});

function mount(locale: GalleryLocale): HTMLDivElement {
  window.localStorage.setItem('netlab-locale', locale);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter>
        <GalleryLocaleProvider locale={locale}>
          <Ipv6NdDemo />
        </GalleryLocaleProvider>
      </MemoryRouter>,
    ),
  );
  return host;
}

const byId = (el: ParentNode, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function click(el: HTMLElement | null) {
  act(() => el!.click());
}

/** Move the slider the way a learner does: React listens for input events on a range. */
function stepTo(el: HTMLElement, index: number) {
  const input = byId(el, 'nd-step') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, String(index));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const rows = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-testid^="nd-event-"]')].map((row) => row.textContent ?? '');

// TC-3230 (REQ-500): the timeline shows only what has happened up to the slider's event.
describe('the NUD timeline reveals events only as the learner steps (TC-3230)', () => {
  for (const [locale, deleted, stale] of [
    ['en', 'entry is gone at 48 s', 'a STALE entry is still used'],
    ['ja', '48 s にエントリが消えます', 'STALE のエントリもそのまま使われます'],
  ] as const) {
    it(`in ${locale}`, () => {
      const el = mount(locale);
      click(byId(el, 'nd-guess-drop-now'));
      click(byId(el, 'nd-reveal-button'));

      const reveal = byId(el, 'nd-reveal')!.textContent ?? '';
      expect(reveal).not.toMatch(/\d+ s/);
      const timeline = byId(el, 'nd-timeline')!;
      expect(rows(el)).toHaveLength(1);
      expect(rows(el)[0]).toContain('0 s');
      expect(timeline.textContent).not.toContain('48 s');
      expect(byId(el, 'nd-final')).toBeNull();

      stepTo(el, 4);
      expect(rows(el)).toHaveLength(5);
      expect(rows(el)[4]).toContain('40 s');
      expect(rows(el)[4]).toContain('DELAY');
      expect(timeline.textContent).not.toContain('48 s');
      expect(byId(el, 'nd-final')).toBeNull();

      stepTo(el, 9);
      expect(rows(el)).toHaveLength(10);
      expect(rows(el)[9]).toContain('48 s');
      expect(byId(el, 'nd-final')!.textContent).toContain(deleted);
      expect(byId(el, 'nd-why')!.textContent).toContain(stale);
    });
  }
});

// TC-3301 (REQ-535): the learner causes the duplicate by picking the MAC whose address node C holds.
describe('the DAD card is answered by node C only for C’s address (TC-3301)', () => {
  for (const [locale, nodeC, ns, na, silence, duplicate, preferred] of [
    [
      'en',
      'Node C',
      'Neighbor Solicitation from :: to ff02::1:ff7a:19c',
      'Node C holds 2001:db8:1:0:3e22:fbff:fe7a:19c and answers with a Neighbor Advertisement to ff02::1',
      'No answer',
      'duplicate',
      'preferred',
    ],
    [
      'ja',
      'ノード C',
      ':: から ff02::1:ff7a:19c へ近隣要請（NS）',
      'ノード C は 2001:db8:1:0:3e22:fbff:fe7a:19c を持っているので、ff02::1 宛ての近隣広告（NA）で答える',
      '応答なし',
      '重複',
      '優先',
    ],
  ] as const) {
    it(`in ${locale}`, () => {
      const el = mount(locale);
      click(byId(el, 'nd-guess-drop-now'));
      click(byId(el, 'nd-reveal-button'));
      const card = byId(el, 'nd-dad-card')!;
      expect(card.textContent).toContain(nodeC);
      expect(byId(el, 'nd-node-c')!.textContent).toContain('2001:db8:1:0:3e22:fbff:fe7a:19c');
      expect(card.querySelector('[data-testid^="nd-in-use"]')).toBeNull();

      click(byId(el, 'nd-mac-3c22fb7a019c'));
      const steps = () =>
        [...card.querySelectorAll('[data-testid^="nd-dad-step-"]')].map((s) => s.textContent ?? '');
      expect(steps()).toHaveLength(2);
      expect(steps()[0]).toContain(ns);
      expect(steps()[1]).toContain(na);
      expect(byId(el, 'nd-dad')!.getAttribute('data-usable')).toBe('false');
      expect(byId(el, 'nd-dad')!.textContent).toContain(duplicate);

      click(byId(el, 'nd-mac-02005e100001'));
      expect(steps()).toHaveLength(2);
      expect(steps()[0]).toContain('ff02::1:ff10:1');
      expect(steps()[1]).toContain(silence);
      expect(byId(el, 'nd-dad')!.getAttribute('data-usable')).toBe('true');
      expect(byId(el, 'nd-dad')!.textContent).toContain(preferred);
    });
  }
});
