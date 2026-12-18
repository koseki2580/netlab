import { beforeAll, describe, expect, it } from 'vitest';
import { RouterForwarder } from '../layers/l3-network/RouterForwarder';
import { layerRegistry } from '../registry/LayerRegistry';
import { NetlabError } from '../errors';
import { isIcmpMessage } from '../types/packets';
import { singleRouterTopology } from './__fixtures__/topologies';
import { makeEngine } from './__fixtures__/helpers';
import { buildPing } from './buildPing';

beforeAll(() => {
  layerRegistry.register({
    layerId: 'l3',
    nodeTypes: {},
    forwarder: (nodeId, topology) => new RouterForwarder(nodeId, topology),
  });
});

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof NetlabError ? error.code : 'not-a-netlab-error';
  }
}

describe('buildPing', () => {
  it('TC-3322: builds an ICMP echo request from the node to the address', () => {
    const topology = singleRouterTopology();

    const packet = buildPing({ topology, from: 'client-1', to: '203.0.113.10' });
    const ip = packet.frame.payload;

    expect(packet.srcNodeId).toBe('client-1');
    expect(packet.dstNodeId).toBe('server-1');
    expect(packet.currentDeviceId).toBe('client-1');
    expect(ip.srcIp).toBe('10.0.0.10');
    expect(ip.dstIp).toBe('203.0.113.10');
    expect(ip.ttl).toBe(64);
    expect(isIcmpMessage(ip.payload) && ip.payload.type).toBe(8);

    // An address nobody owns is still a destination; a router's own address is its.
    expect(buildPing({ topology, from: 'client-1', to: '198.51.100.1' }).dstNodeId).toBe(
      '198.51.100.1',
    );
    expect(buildPing({ topology, from: 'client-1', to: '10.0.0.1', ttl: 3 })).toMatchObject({
      dstNodeId: 'router-1',
      frame: { payload: { ttl: 3 } },
    });
    // A router sends from its first interface.
    expect(buildPing({ topology, from: 'router-1', to: '203.0.113.10' }).frame.payload.srcIp).toBe(
      '10.0.0.1',
    );
  });

  it('TC-3323: is delivered at the destination when sent', async () => {
    const topology = singleRouterTopology();
    const engine = makeEngine(topology);

    await engine.send(buildPing({ topology, from: 'client-1', to: '203.0.113.10' }));

    const { traces } = engine.getState();
    const trace = traces[traces.length - 1];
    expect(trace?.status).toBe('delivered');
    expect(trace?.hops[trace.hops.length - 1]).toMatchObject({
      event: 'deliver',
      nodeId: 'server-1',
    });
  });

  it('TC-3324: refuses an unknown node, a node without an IPv4 address, and an IPv6 target', () => {
    const topology = singleRouterTopology();
    topology.nodes.push({
      id: 'bare',
      type: 'client',
      position: { x: 0, y: 0 },
      data: { label: 'Bare', role: 'client', layerId: 'l7' },
    });

    expect(codeOf(() => buildPing({ topology, from: 'nope', to: '203.0.113.10' }))).toBe(
      'invariant/not-found',
    );
    expect(codeOf(() => buildPing({ topology, from: 'bare', to: '203.0.113.10' }))).toBe(
      'invariant/no-ip',
    );
    expect(codeOf(() => buildPing({ topology, from: 'client-1', to: '2001:db8::1' }))).toBe(
      'invariant/no-ip',
    );
  });

  it('TC-3765: refuses a node id or any other non-address as `to`, naming the address to use', () => {
    const topology = singleRouterTopology();
    const errorOf = (to: string) => {
      try {
        buildPing({ topology, from: 'client-1', to });
        return null;
      } catch (error) {
        return error instanceof NetlabError ? error : null;
      }
    };

    const byId = errorOf('server-1');
    expect(byId?.code).toBe('invariant/no-ip');
    expect(byId?.message).toContain('server-1');
    expect(byId?.message).toContain("to: '203.0.113.10'");
    for (const notAnAddress of ['', 'nope', '10.0.0', '10.0.0.256', ' 203.0.113.10']) {
      expect(errorOf(notAnAddress)?.code).toBe('invariant/no-ip');
    }
    // An address is still taken, whether or not a device owns it.
    expect(errorOf('203.0.113.10')).toBeNull();
    expect(errorOf('198.51.100.1')).toBeNull();
  });
});
