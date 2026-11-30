/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import L4sDemo from './L4sDemo';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter>
        <L4sDemo />
      </MemoryRouter>,
    ),
  );
  const byId = (id: string) => host!.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string) => act(() => byId(id)!.click());
  return { byId, click };
}

/** Reveals the three senders, then turns the L4S sender's loss response off. */
function breakTheRule() {
  const view = mount();
  view.click('l4s-guess-l4s');
  view.click('l4s-reveal-button');
  view.click('rulebreak-l4s-guess-drops-pile-up');
  view.click('rulebreak-l4s-toggle');
  return view;
}

describe('TC-2805: with the loss response off, the L4S chart shows the window running away, not a calm delay', () => {
  it('the chart plots the window per round trip against the line, and the shown sender is labelled as ignoring loss', () => {
    const { byId } = breakTheRule();
    const chart = byId('l4s-chart')!;
    expect(chart.getAttribute('data-metric')).toBe('window');
    expect(chart.getAttribute('aria-label')).toContain('695');
    expect(chart.getAttribute('aria-label')).toContain('100');
    expect(host!.textContent).toContain('Shown: L4S (ignoring loss)');
  });
  it('restoring the rule plots the queueing delay again', () => {
    const { byId, click } = breakTheRule();
    click('rulebreak-l4s-toggle');
    expect(byId('l4s-chart')!.getAttribute('data-metric')).toBe('delay');
    expect(host!.textContent).not.toContain('ignoring loss');
  });
});

describe('TC-2806: the L4S lesson writes packet counts with thousands separators', () => {
  it('the readout of the broken run says 33,750 dropped', () => {
    const { byId } = breakTheRule();
    expect(byId('l4s-mine')!.textContent).toContain('dropped 33,750');
  });
});
