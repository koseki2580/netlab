import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Http3Demo from './Http3Demo';

const render = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <Http3Demo />
    </MemoryRouter>,
  );

describe('Http3Demo', () => {
  it('renders the HTTP/3 QUIC demo controls', () => {
    const html = render();
    expect(html).toContain('HTTP/3 over QUIC');
    expect(html).toContain('Enable QUIC Stream Loss');
  });

  // TC-3293: before the learner runs the transfer, no outcome is shown.
  it('TC-3293: on load no stream reads complete, a Run button is offered and the brief names no lost stream', () => {
    const html = render();
    expect(html).toContain('data-testid="h3-run"');
    expect(html).not.toMatch(/data-status="complete"/);
    expect(html).not.toContain(': complete');
    expect(html).toContain('not sent yet');
    expect(html).toContain('No packet is lost yet');
    expect(html).not.toContain('The loss here hits stream 4');
    expect(html).not.toContain('h3:frame(');
    // The rule that decides the outcome is stated only after a loss has run (REQ-656).
    expect(html).not.toContain('rulebreak-http3-per-stream-order');
    expect(html).not.toMatch(/holds? up only|stalls only one/);
  });
});
