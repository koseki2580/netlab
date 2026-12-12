import { describe, expect, it } from 'vitest';
import type { PacketHop, PacketTrace } from '../../src/types/simulation';
import { buildOspfConvergenceTopology } from '../../src/scenarios/ospf-convergence';
import { routeComparison } from '../components/stateAtStep';
import { addressOwner, probeHandedTo, probePath, probeRoutesUsed } from './OspfConvergenceDemo';
import { simHarness } from '../networking/simHarness';
import { ospfLinkCosts } from './OspfLinkCosts';

function hop(step: number, nodeLabel: string, event: PacketHop['event']): PacketHop {
  return {
    step,
    nodeId: nodeLabel.toLowerCase(),
    nodeLabel,
    srcIp: '10.1.0.10',
    dstIp: '10.4.0.10',
    ttl: 64,
    protocol: 'ICMP',
    event,
    timestamp: step,
  };
}

function trace(hops: PacketHop[]): PacketTrace {
  return { packetId: 'p', srcNodeId: 'c1', dstNodeId: 'c2', hops, status: 'delivered' };
}

describe('the OSPF lesson names the route a probe took', () => {
  it('reads the request leg by device, leaving out ARP and the reply', () => {
    const path = probePath(
      trace([
        hop(0, 'C1', 'create'),
        hop(1, 'R1', 'forward'),
        hop(2, 'R2', 'forward'),
        hop(3, 'R4', 'arp-request'),
        hop(4, 'C2', 'arp-reply'),
        hop(5, 'R4', 'forward'),
        hop(6, 'C2', 'deliver'),
        hop(7, 'C2', 'create'),
        hop(8, 'R4', 'forward'),
      ]),
    );
    expect(path).toBe('C1 → R1 → R2 → R4 → C2');
  });

  it('ends at the device that dropped it', () => {
    expect(
      probePath(trace([hop(0, 'C1', 'create'), hop(1, 'R1', 'drop'), hop(2, 'R2', 'forward')])),
    ).toBe('C1 → R1');
  });
});

// TC-253: the lesson lists each inter-router link's OSPF cost, per direction.
describe('the OSPF lesson lists its link costs', () => {
  it('reads each end of every inter-router link, and leaves host links out', () => {
    expect(ospfLinkCosts(buildOspfConvergenceTopology(false))).toEqual([
      { id: 'e-r1-r2', from: 'R1', to: 'R2', forward: 1, reverse: 1, down: false },
      { id: 'e-r1-r3', from: 'R1', to: 'R3', forward: 3, reverse: 1, down: false },
      { id: 'e-r2-r4', from: 'R2', to: 'R4', forward: 1, reverse: 1, down: false },
      { id: 'e-r3-r4', from: 'R3', to: 'R4', forward: 1, reverse: 1, down: false },
    ]);
  });

  it('marks the failed link down', () => {
    const failed = ospfLinkCosts(buildOspfConvergenceTopology(true));
    expect(failed.find((link) => link.id === 'e-r2-r4')?.down).toBe(true);
    expect(failed.filter((link) => link.down)).toHaveLength(1);
  });
});

// TC-708: a route found with the link in another state is never shown as the current one.
describe('which probe route the OSPF lesson calls current (TC-708)', () => {
  const up = { packetId: 'a', linkDown: false, path: 'C1 → R1 → R2 → R4 → C2' };
  const down = { packetId: 'b', linkDown: true, path: 'C1 → R1 → R3 → R4 → C2' };

  it('keeps the last probe as current while the link is as it was', () => {
    expect(routeComparison([up], false)).toEqual({ current: up, previous: null });
  });

  it('retires the up-link probe to "previous" once the link has failed', () => {
    expect(routeComparison([up], true)).toEqual({ current: null, previous: up });
  });

  it('shows the down-link probe as current and the up-link one as previous', () => {
    expect(routeComparison([up, down], true)).toEqual({ current: down, previous: up });
  });
});

describe('TC-3206: each router’s table marks the row the probe used; next hops name their router', () => {
  const used = async (linkDown: boolean) => {
    const harness = simHarness(buildOspfConvergenceTopology(linkDown));
    const trace = await harness.engine.ping('c1', '10.4.0.10');
    return probeRoutesUsed(trace).map((row) => `${row.label}: ${row.destination} → ${row.nextHop}`);
  };

  it('link up: R1, R2 and R4 used 10.4.0.0/24, R1 via 10.0.12.2; R3 none', async () => {
    const rows = await used(false);
    expect(rows[0]).toBe('R1: 10.4.0.0/24 → 10.0.12.2');
    expect(rows.map((row) => row.split(':')[0])).toEqual(['R1', 'R2', 'R4']);
  });

  it('link down: R1 goes via 10.0.13.2 and R3 used the row', async () => {
    const rows = await used(true);
    expect(rows[0]).toBe('R1: 10.4.0.0/24 → 10.0.13.2');
    expect(rows.map((row) => row.split(':')[0])).toEqual(['R1', 'R3', 'R4']);
  });

  it('names the router that owns a next-hop address', () => {
    const topology = buildOspfConvergenceTopology(false);
    expect(addressOwner(topology, '10.0.12.2')).toBe('R2');
    expect(addressOwner(topology, '10.0.13.2')).toBe('R3');
    expect(addressOwner(topology, 'direct')).toBeNull();
  });
});

describe('TC-3469: the router R1 handed the probe to (REQ-612)', () => {
  it('reads R2 or R3 from the path, and none when the probe never left R1', () => {
    const via = (second: string) =>
      trace([
        hop(0, 'C1', 'create'),
        hop(1, 'R1', 'forward'),
        hop(2, second, 'forward'),
        hop(3, 'R4', 'forward'),
        hop(4, 'C2', 'deliver'),
      ]);
    expect(probeHandedTo(via('R2'))).toBe('R2');
    expect(probeHandedTo(via('R3'))).toBe('R3');
    expect(probeHandedTo(trace([hop(0, 'C1', 'create'), hop(1, 'R1', 'drop')]))).toBeNull();
  });
});
