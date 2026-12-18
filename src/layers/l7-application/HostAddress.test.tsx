import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HostAddress } from './ClientNode';

/** REQ-770: a dual-stack host shows both of its addresses on the diagram. */
describe('HostAddress', () => {
  it('TC-3815: shows the IPv6 address under the IPv4 one when the host has both, and only one otherwise', () => {
    const both = renderToStaticMarkup(<HostAddress ip="10.0.1.10" ipv6="2001:db8:1::10" />);
    expect(both).toMatch(/data-testid="topology-node-ip"[^>]*>10\.0\.1\.10</);
    expect(both).toMatch(/data-testid="topology-node-ipv6"[^>]*>2001:db8:1::10</);

    const v4 = renderToStaticMarkup(<HostAddress ip="10.0.1.10" />);
    expect(v4).toContain('10.0.1.10');
    expect(v4).not.toContain('topology-node-ipv6');

    const v6 = renderToStaticMarkup(<HostAddress ip={undefined} ipv6="2001:db8:1::10" />);
    expect(v6).toMatch(/data-testid="topology-node-ipv6"[^>]*>2001:db8:1::10</);
  });
});
