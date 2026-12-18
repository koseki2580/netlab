/* @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GalleryLocaleProvider } from '../localeContext';
import { FlightChain, useFlight } from './lessonFlight';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** TC-3733 — a lesson's own packet moves for its time, then stops; with reduced motion it is placed at once (REQ-729). */
function Harness({ run }: { run: number | null }) {
  const { moving, progress } = useFlight(run, 1000);
  return (
    <GalleryLocaleProvider locale="en">
      <FlightChain
        testId="chain"
        nodes={[
          { id: 'a', label: 'PC' },
          { id: 'b', label: 'R1' },
        ]}
        path={[0, 1]}
        progress={progress}
        moving={moving}
        dropped
      />
      {moving ? null : <output data-testid="verdict">{run === null ? '' : 'done'}</output>}
    </GalleryLocaleProvider>
  );
}

let root: Root | null = null;
let host: HTMLDivElement;
const setReduced = (reduce: boolean) =>
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: reduce && query.includes('reduce'), media: query }),
  });
const render = (run: number | null) => act(() => root!.render(<Harness run={run} />));
const packet = () => host.querySelector('[data-testid="chain-packet"]');
const verdict = () => host.querySelector('[data-testid="verdict"]')?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
  vi.useRealTimers();
});

describe('TC-3733: the verdict waits for the packet to stop', () => {
  it('moves until its time has passed, then stops where the path ends', () => {
    setReduced(false);
    render(null);
    expect(packet()).toBeNull();
    render(1);
    act(() => vi.advanceTimersByTime(400));
    expect(packet()?.getAttribute('data-moving')).toBe('true');
    expect(verdict()).toBeNull();
    act(() => vi.advanceTimersByTime(700));
    expect(packet()?.getAttribute('data-moving')).toBe('false');
    expect(packet()?.getAttribute('data-at')).toBe('b');
    expect(verdict()).toBe('done');
    expect(host.querySelector('svg')?.getAttribute('aria-label')).toContain('stopped at R1');
  });
  it('a second send starts from the beginning again', () => {
    setReduced(false);
    render(1);
    act(() => vi.advanceTimersByTime(1100));
    expect(verdict()).toBe('done');
    render(2);
    expect(verdict()).toBeNull();
  });
  it('with reduced motion the packet is placed at once', () => {
    setReduced(true);
    render(1);
    expect(packet()?.getAttribute('data-moving')).toBe('false');
    expect(verdict()).toBe('done');
  });
});
