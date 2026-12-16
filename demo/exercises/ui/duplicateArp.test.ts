import { describe, expect, it } from 'vitest';
import { lanBehindRouter, macFor, withNodeData } from '../templates/shared/build';
import { duplicateArpExchange } from './duplicateArp';

/**
 * TC-3495, TC-3528 — two devices with one address: the simulator's run of the
 * ARP question for it, answered twice, and the answer the asker keeps
 * (REQ-623, REQ-638).
 */
describe('the ARP exchange for an address two devices hold (TC-3495, TC-3528)', () => {
  it('a PC that took the router’s LAN address: another PC asks, the router and the PC answer', async () => {
    const thief = withNodeData(lanBehindRouter(), 'pc2', { ip: '192.168.1.1' });
    const exchange = await duplicateArpExchange(thief, {
      diagnosis: 'duplicate-address',
      address: '192.168.1.1',
      relatedNodeIds: ['pc2', 'r1'],
    });
    expect(exchange).toEqual({
      address: '192.168.1.1',
      asker: 'pc1',
      answers: [
        { nodeId: 'pc2', mac: macFor('pc2') },
        { nodeId: 'r1', mac: macFor('r1:lan') },
      ],
      kept: 'r1',
    });
  });

  it('two PCs with one address: the router asks for it', async () => {
    const twins = withNodeData(lanBehindRouter(), 'pc2', { ip: '192.168.1.10' });
    const exchange = await duplicateArpExchange(twins, {
      diagnosis: 'duplicate-address',
      address: '192.168.1.10',
      relatedNodeIds: ['pc1', 'pc2'],
    });
    expect(exchange?.asker).toBe('r1');
    expect(exchange?.answers.map((answer) => answer.mac)).toEqual([macFor('pc1'), macFor('pc2')]);
    expect(exchange?.kept).toBe('pc2');
  });

  it('says nothing when the two are not named (a find-the-fault exercise) or it is another cause', async () => {
    expect(
      await duplicateArpExchange(lanBehindRouter(), { diagnosis: 'duplicate-address' }),
    ).toBeNull();
    expect(
      await duplicateArpExchange(lanBehindRouter(), {
        diagnosis: 'wrong-network',
        address: '192.168.1.10',
        relatedNodeIds: ['pc1'],
      }),
    ).toBeNull();
  });
});
