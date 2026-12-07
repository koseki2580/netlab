/**
 * TC-3204 (REQ-487): the multi-hop lesson names only next hops a device on
 * the diagram has, and says which route row each router used for a ping.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import { MULTI_HOP_DEMO_TOPOLOGY } from './MultiHopDemo';
import { routesUsedToward } from './multiHopRoutesUsed';

const SERVER = '203.0.113.10';

describe('TC-3204: the multi-hop lesson’s next hops and the rows a ping used', () => {
  it('names as next hop only addresses a device on the diagram has', () => {
    const addresses = new Set(
      MULTI_HOP_DEMO_TOPOLOGY.nodes.flatMap((node) => [
        ...(node.data.ip ? [node.data.ip] : []),
        ...(node.data.interfaces ?? []).map((side) => side.ipAddress),
      ]),
    );
    const nextHops = MULTI_HOP_DEMO_TOPOLOGY.nodes.flatMap((node) =>
      (node.data.staticRoutes ?? []).map((route) => route.nextHop),
    );
    expect(nextHops).not.toContain('203.0.113.254');
    for (const hop of nextHops.filter((hop) => hop !== 'direct')) {
      expect(addresses, hop).toContain(hop);
    }
  });

  it('TTL 1: R-1 looks up no route; TTL 2: R-1’s row; TTL 3: R-1’s and R-2’s rows', async () => {
    const harness = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
    const used = async (ttl: number) =>
      routesUsedToward(await harness.engine.ping('client-1', SERVER, { ttl }), SERVER).map(
        (row) => `${row.label}: ${row.destination} → ${row.nextHop}`,
      );
    expect(await used(1)).toEqual([]);
    expect(await used(2)).toEqual(['R-1: 203.0.113.0/24 → 172.16.0.2']);
    expect(await used(3)).toEqual([
      'R-1: 203.0.113.0/24 → 172.16.0.2',
      'R-2: 203.0.113.0/24 → direct',
    ]);
  });
});
