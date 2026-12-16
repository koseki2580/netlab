import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Http2Demo from './Http2Demo';

describe('Http2Demo', () => {
  // TC-3564: what the page says before anything has been sent (the rest is e2e).
  it('TC-3564: opens with eight segments to choose from and no outcome', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Http2Demo />
      </MemoryRouter>,
    );

    expect(html).toContain('HTTP/2 Multiplexing');
    expect(html.match(/data-testid="h2-segment-\d"/g)).toHaveLength(8);
    expect(html).not.toContain('data-state="complete"');
    expect(html).not.toMatch(/stall|head-of-line/i);
  });
});
