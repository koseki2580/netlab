// @vitest-environment node
/**
 * Server rendering (REQ-570): a framework that streams a page on the server
 * (Next.js App Router prerendering a 'use client' page) resolves lazy parts
 * before it sends the HTML, so everything NetlabApp renders there runs in Node,
 * with no `document`, `window` or `Worker`.
 */
import '../../layers/l1-physical';
import '../../layers/l2-datalink';
import '../../layers/l3-network';
import '../../layers/l7-application';
import { createElement } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { NetlabApp } from '../NetlabApp';
import { SSR_TOPOLOGY } from './serverRender.fixture';

/** Streams `element` as a framework's server does, waiting for every lazy part. */
function prerender(element: React.ReactElement): Promise<{ html: string; errors: unknown[] }> {
  return new Promise((resolve, reject) => {
    const errors: unknown[] = [];
    let html = '';
    const sink = new Writable({
      write(chunk, _encoding, done) {
        html += String(chunk);
        done();
      },
    });
    sink.on('finish', () => resolve({ html, errors }));
    const stream = renderToPipeableStream(element, {
      onAllReady: () => stream.pipe(sink),
      onShellError: reject,
      onError: (error) => {
        errors.push(error);
      },
    });
  });
}

describe('server rendering (REQ-570)', () => {
  it('TC-3370: NetlabApp with simulation prerenders in Node to its canvas host, with no error', async () => {
    expect(typeof document).toBe('undefined');
    const { html, errors } = await prerender(
      createElement(NetlabApp, { topology: SSR_TOPOLOGY, simulation: true, height: 480 }),
    );
    expect(errors.map((error) => String(error))).toEqual([]);
    expect(html).toContain('data-testid="netlab-canvas"');
    // The drawing is the browser's: the server sends the host, not a half-drawn graph.
    expect(html).not.toContain('data-testid="maxgraph-canvas"');
  });

  it('TC-3371: NetlabApp without simulation prerenders in Node with no error', async () => {
    const { html, errors } = await prerender(
      createElement(NetlabApp, { topology: SSR_TOPOLOGY, height: 360 }),
    );
    expect(errors.map((error) => String(error))).toEqual([]);
    expect(html).toContain('data-testid="netlab-canvas"');
  });
});
