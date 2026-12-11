import type { NetworkTopology } from '../../types/topology';

/** The README's client — router — server, as a server-rendered page would pass it. */
export const SSR_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 60, y: 170 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 300, y: 170 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:01',
          },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 540, y: 170 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1', targetHandle: 'eth0' },
    { id: 'e2', source: 'router-1', target: 'server-1', sourceHandle: 'eth1' },
  ],
  areas: [],
  routeTables: new Map(),
};
