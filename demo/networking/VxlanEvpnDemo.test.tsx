/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GalleryLocaleProvider, type GalleryLocale } from '../localeContext';
import VxlanEvpnDemo from './VxlanEvpnDemo';

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
});

function render(locale: GalleryLocale) {
  // `DemoShell` reads the language from storage.
  localStorage.setItem('netlab-locale', locale);
  act(() =>
    root.render(
      <MemoryRouter>
        <GalleryLocaleProvider locale={locale}>
          <VxlanEvpnDemo />
        </GalleryLocaleProvider>
      </MemoryRouter>,
    ),
  );
}

const text = (id: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.textContent ?? '';

const toggle = () =>
  act(() =>
    container.querySelector<HTMLButtonElement>('[data-testid="arp-suppression-toggle"]')!.click(),
  );

// TC-2920 (AC-331): ARP suppression is shown as a model of what Leaf1 would do,
// never as the simulator's traffic, and suppression off is not called a "miss".
describe('ARP suppression in the VXLAN lesson is a model (TC-2920)', () => {
  it('names the request it models and says the simulated ping never sends it', () => {
    render('en');
    const model = text('arp-suppression-model');
    expect(model).toContain('modelled');
    expect(model).toContain('same layer-2 VNI as Host B');
    expect(model).toContain('RFC 7432 §10');
    expect(model).toContain('only ARPs for its gateway, 10.10.0.1');
    expect(model).toContain('changes nothing the simulator sends');

    expect(text('arp-suppression')).toContain('Suppression on — hit');
    expect(text('arp-suppression')).toContain('02:00:00:00:00:0b');
    toggle();
    expect(text('arp-suppression')).toContain('Suppression off');
    expect(text('arp-suppression')).toContain('floods the request to every VTEP in VNI 10000');
    expect(text('arp-suppression')).not.toContain('miss');
  });

  it('says the same in Japanese', () => {
    render('ja');
    const model = text('arp-suppression-model');
    expect(model).toContain('モデル');
    expect(model).toContain('ゲートウェイ 10.10.0.1 だけ');
    expect(model).toContain('シミュレーターが送るものは何も変わりません');
    expect(text('arp-suppression')).toContain('抑止あり — ヒット');
    toggle();
    expect(text('arp-suppression')).toContain('抑止なし');
    expect(text('arp-suppression')).not.toContain('ミス');
  });
});
