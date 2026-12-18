/* @vitest-environment jsdom */

/** REQ-777 — the topology editor lays itself out for the width it is given (TC-3830..TC-3832). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GraphEngineProps } from '../engine/types';
import { TopologyEditor } from './TopologyEditor';

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let minimapDrawn: boolean | null = null;

/** A stand-in canvas that says whether it was asked to draw its minimap. */
function ProbeEngine({ minimap = true }: GraphEngineProps) {
  minimapDrawn = minimap;
  return <div data-testid="editor-canvas" />;
}

/** Every observer created, so a test can report a width the way a browser would. */
const observers: { callback: ResizeObserverCallback; target: Element | null }[] = [];
class FakeResizeObserver {
  private readonly entry: { callback: ResizeObserverCallback; target: Element | null };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, target: null };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.target = target;
  }
  unobserve() {}
  disconnect() {
    this.entry.target = null;
  }
}

function resizeTo(width: number) {
  act(() => {
    for (const { callback, target } of observers) {
      if (!target) continue;
      callback(
        [{ target, contentRect: { width, height: 600 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    }
  });
}

const testid = (id: string) => container!.querySelector(`[data-testid="${id}"]`);
const style = (id: string) => (testid(id) as HTMLElement).style;

function render(layout?: 'auto' | 'wide' | 'narrow') {
  act(() => {
    root?.render(
      <TopologyEditor engine={ProbeEngine} {...(layout !== undefined ? { layout } : {})} />,
    );
  });
}

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  observers.length = 0;
  minimapDrawn = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
});

describe('the topology editor on a narrow screen', () => {
  it('TC-3830: at 390px wide the device list, the hint and the minimap are left out and the panel stands under the canvas', () => {
    render();
    resizeTo(390);
    expect(testid('editor-palette')).toBeNull();
    expect(testid('editor-connect-hint')).toBeNull();
    expect(minimapDrawn).toBe(false);
    // The row holding the canvas and the panel runs top to bottom.
    const row = testid('editor-sidebar')!.parentElement!;
    expect(row.style.flexDirection).toBe('column');
    expect(row.getAttribute('data-layout')).toBe('narrow');
    expect(style('editor-sidebar').width).toBe('auto');
    // The toolbar wraps; its buttons and Run are 44px touch targets.
    const toolbar = testid('editor-run')!.parentElement!;
    expect(toolbar.style.flexWrap).toBe('wrap');
    for (const button of toolbar.querySelectorAll('button')) {
      expect((button as HTMLElement).style.minHeight).toBe('44px');
    }
    expect(style('editor-run-outcome').flexBasis).toBe('100%');
    expect(style('editor-run-outcome').marginLeft).toBe('0px');
  });

  it('TC-3831: at 1280px wide the editor keeps its device list, hint, minimap and side panel', () => {
    render();
    resizeTo(1280);
    expect(testid('editor-palette')).not.toBeNull();
    expect(testid('editor-connect-hint')).not.toBeNull();
    expect(minimapDrawn).toBe(true);
    expect(style('editor-sidebar').width).toBe('300px');
    expect(testid('editor-run')!.parentElement!.style.flexWrap).not.toBe('wrap');
    // Made narrow, it changes layout; made wide again, it changes back.
    resizeTo(390);
    expect(testid('editor-palette')).toBeNull();
    resizeTo(1000);
    expect(testid('editor-palette')).not.toBeNull();
  });

  it('TC-3832: `layout` keeps one layout whatever the width', () => {
    render('wide');
    resizeTo(390);
    expect(testid('editor-palette')).not.toBeNull();
    expect(minimapDrawn).toBe(true);
    render('narrow');
    resizeTo(1280);
    expect(testid('editor-palette')).toBeNull();
    expect(minimapDrawn).toBe(false);
  });
});
