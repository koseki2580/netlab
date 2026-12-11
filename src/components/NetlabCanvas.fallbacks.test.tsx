/* @vitest-environment jsdom */

// REQ-576 / REQ-577: a canvas dropped into a page with no sized parent and no
// theme scope still shows a network.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETLAB_DARK_THEME, NETLAB_LIGHT_THEME } from '../theme';
import type { NetworkTopology } from '../types/topology';
import { NetlabApp } from './NetlabApp';
import { NetlabCanvas } from './NetlabCanvas';
import { NetlabProvider } from './NetlabProvider';
import { NetlabThemeScope } from './NetlabThemeScope';

// The graph engine is the boundary these tests do not need: they look at the
// canvas's own box.
vi.mock('./engine/SimulatorMaxGraph', () => ({ SimulatorMaxGraph: () => null }));

const topology: NetworkTopology = { nodes: [], edges: [], areas: [], routeTables: new Map() };

let container: HTMLDivElement;
let root: Root;
let warn: ReturnType<typeof vi.spyOn>;

/** Lays every element out with this height, as a browser would measure it. */
function layOutAt(height: number) {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 600, height),
  ] as unknown as DOMRectList);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 600, height),
  );
}

async function render(node: ReactNode): Promise<HTMLElement> {
  await act(async () => root.render(node));
  const canvas = container.querySelector<HTMLElement>('[data-testid="netlab-canvas"]');
  if (!canvas) throw new Error('no canvas');
  return canvas;
}

const canvasIn = (props: Parameters<typeof NetlabCanvas>[0] = {}) => (
  <NetlabProvider topology={topology}>
    <NetlabCanvas {...props} />
  </NetlabProvider>
);

function heightWarnings(): string[] {
  return warn.mock.calls
    .map((call: unknown[]) => call.slice(1).join(' '))
    .filter((text: string) => text.includes('give the parent a height'));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('NetlabCanvas in a parent with no height (REQ-576)', () => {
  it('TC-3383: takes 400 px and says the parent needs a height', async () => {
    layOutAt(0);
    const canvas = await render(canvasIn());

    expect(canvas.style.height).toBe('400px');
    expect(heightWarnings()).toHaveLength(1);
  });

  it('TC-3384: leaves a sized parent alone', async () => {
    layOutAt(300);
    const canvas = await render(canvasIn());

    expect(canvas.style.height).toBe('100%');
    expect(heightWarnings()).toHaveLength(0);
  });
});

describe('NetlabCanvas without a theme scope (REQ-577)', () => {
  it('TC-3385: sets the dark theme, or the light one with colorMode="light"', async () => {
    const dark = await render(canvasIn());
    expect(dark.style.getPropertyValue('--netlab-bg-primary')).toBe(NETLAB_DARK_THEME.bgPrimary);

    const light = await render(canvasIn({ colorMode: 'light' }));
    expect(light.style.getPropertyValue('--netlab-bg-primary')).toBe(NETLAB_LIGHT_THEME.bgPrimary);
  });

  it('TC-3386: sets no theme variable inside a scope, or inside NetlabApp', async () => {
    const scoped = await render(<NetlabThemeScope>{canvasIn()}</NetlabThemeScope>);
    expect(scoped.style.getPropertyValue('--netlab-bg-primary')).toBe('');

    const inApp = await render(<NetlabApp topology={topology} theme={{ bgPrimary: '#123456' }} />);
    expect(inApp.style.getPropertyValue('--netlab-bg-primary')).toBe('');
  });
});
