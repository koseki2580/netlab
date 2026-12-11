/* @vitest-environment jsdom */
/**
 * Hydration (REQ-570): the markup a server streams for NetlabApp hydrates in the
 * browser with no mismatch, and the canvas then draws its devices.
 */
import '../../layers/l1-physical';
import '../../layers/l2-datalink';
import '../../layers/l3-network';
import '../../layers/l7-application';
import { act, createElement } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NetlabApp } from '../NetlabApp';
import { SSR_TOPOLOGY } from './serverRender.fixture';

/** Streams `element` with no `window` or `document`, as a Node server would. */
async function serverHtml(element: React.ReactElement): Promise<string> {
  vi.stubGlobal('window', undefined);
  vi.stubGlobal('document', undefined);
  try {
    return await new Promise((resolve, reject) => {
      let html = '';
      const sink = new Writable({
        write(chunk, _encoding, done) {
          html += String(chunk);
          done();
        },
      });
      sink.on('finish', () => resolve(html));
      const stream = renderToPipeableStream(element, {
        onAllReady: () => stream.pipe(sink),
        onShellError: reject,
        onError: reject,
      });
    });
  } finally {
    vi.unstubAllGlobals();
  }
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
});

describe('hydrating server markup (REQ-570)', () => {
  it('TC-3372: the streamed NetlabApp hydrates with no mismatch, then draws its devices', async () => {
    const app = createElement(NetlabApp, { topology: SSR_TOPOLOGY, simulation: true, height: 480 });
    const html = await serverHtml(app);
    host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);

    const recoverable: unknown[] = [];
    const consoleErrors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      consoleErrors.push(args.map(String).join(' '));
    });
    await act(async () => {
      root = hydrateRoot(host!, app, {
        onRecoverableError: (error) => {
          recoverable.push(error);
        },
      });
    });
    // The engine's code loads after hydration; then it draws the devices.
    await vi.waitFor(
      async () => {
        await act(async () => {
          await new Promise((done) => setTimeout(done, 20));
        });
        expect(host!.querySelector('[data-id="router-1"]')).not.toBeNull();
      },
      { timeout: 15000, interval: 50 },
    );

    expect(recoverable.map(String)).toEqual([]);
    expect(consoleErrors.filter((line) => /hydrat|did not match|server/i.test(line))).toEqual([]);
    expect(host.querySelector('[data-testid="maxgraph-canvas"]')).not.toBeNull();
  }, 30000);
});
