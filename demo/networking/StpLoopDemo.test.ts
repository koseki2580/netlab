import { describe, expect, it } from 'vitest';
import type { NetworkTopology } from '../../src/types/topology';
import {
  blockedLinks,
  buildStpDemoTopology,
  markSpanningTreeLinks,
  stpCaption,
} from './StpLoopDemo';

function linkStates(topology: NetworkTopology): Record<string, string | undefined> {
  return Object.fromEntries(topology.edges.map((edge) => [edge.id, edge.data?.state]));
}

function withStp(
  topology: NetworkTopology,
  switchId: string,
  stpConfig: { priority?: number; disabledPortIds?: string[] },
): NetworkTopology {
  return {
    ...topology,
    nodes: topology.nodes.map((node) =>
      node.id === switchId
        ? { ...node, data: { ...node.data, stpConfig: { ...node.data.stpConfig, ...stpConfig } } }
        : node,
    ),
  };
}

describe('spanning-tree lesson tells the canvas which link is blocked', () => {
  it('marks only the Switch B – Switch C link blocked with Switch A as root', () => {
    expect(linkStates(buildStpDemoTopology())).toEqual({
      'e-ah': 'up',
      'e-bh': 'up',
      'e-ch': 'up',
      'e-ab': 'up',
      'e-ac': 'up',
      'e-bc': 'blocked',
    });
  });

  it('moves the blocked mark when a new root is elected', () => {
    // Switch C becomes root; the link between the two non-roots, A and B, is
    // the one left out of forwarding.
    const reelected = markSpanningTreeLinks(
      withStp(buildStpDemoTopology(), 'switch-c', { priority: 0 }),
    );
    const states = linkStates(reelected);
    expect(states['e-bc']).toBe('up');
    expect(states['e-ac']).toBe('up');
    expect(states['e-ab']).toBe('blocked');
  });

  it('marks a link with a disabled port down, and unblocks the loop it broke', () => {
    const disabled = markSpanningTreeLinks(
      withStp(buildStpDemoTopology(), 'switch-a', { disabledPortIds: ['ab'] }),
    );
    const states = linkStates(disabled);
    expect(states['e-ab']).toBe('down');
    expect(states['e-bc']).toBe('up');
    expect(Object.values(states).filter((state) => state === 'blocked')).toEqual([]);
  });
});

// TC-305
describe('spanning-tree lesson names the end of the blocked link that blocks', () => {
  it('names Switch C on the Switch B – Switch C link with Switch A as root', () => {
    expect(blockedLinks(buildStpDemoTopology())).toEqual([
      { label: 'Switch B – Switch C', blockedAt: ['Switch C'] },
    ]);
  });

  it('names Switch B on the Switch A – Switch B link with C priority 0 and B priority 4096', () => {
    const reelected = markSpanningTreeLinks(
      withStp(withStp(buildStpDemoTopology(), 'switch-c', { priority: 0 }), 'switch-b', {
        priority: 4096,
      }),
    );
    expect(blockedLinks(reelected)).toEqual([
      { label: 'Switch A – Switch B', blockedAt: ['Switch B'] },
    ]);
  });

  it('names Switch A instead when Switch A has the worse bridge ID', () => {
    const reelected = markSpanningTreeLinks(
      withStp(withStp(buildStpDemoTopology(), 'switch-c', { priority: 0 }), 'switch-a', {
        priority: 61440,
      }),
    );
    expect(blockedLinks(reelected)).toEqual([
      { label: 'Switch A – Switch B', blockedAt: ['Switch A'] },
    ]);
  });

  it('reports nothing once a disabled port has taken the loop away', () => {
    const disabled = markSpanningTreeLinks(
      withStp(buildStpDemoTopology(), 'switch-a', { disabledPortIds: ['ab'] }),
    );
    expect(blockedLinks(disabled)).toEqual([]);
  });
});

describe('TC-3240: the canvas brief describes the spanning tree on screen', () => {
  it('names Switch A as root and the B–C detour as the lesson opens', () => {
    const { en, ja } = stpCaption(buildStpDemoTopology());
    expect(en).toContain(
      'Root is Switch A, and spanning tree blocks the Switch B – Switch C link.',
    );
    expect(en).toContain(
      'Press B → C: the blocked segment is not used; traffic detours through Switch A.',
    );
    expect(ja).toContain(
      'ルートは Switch A で、スパニングツリーは Switch B – Switch C のリンクを遮断しています。',
    );
    expect(ja).toContain('Switch A を経由して迂回します');
  });

  it('follows the root the learner made: Switch B at priority 0 blocks A–C', () => {
    const { en, ja } = stpCaption(
      markSpanningTreeLinks(withStp(buildStpDemoTopology(), 'switch-b', { priority: 0 })),
    );
    expect(en).toContain(
      'Root is Switch B, and spanning tree blocks the Switch A – Switch C link.',
    );
    expect(en).toContain(
      'Press A → C: the blocked segment is not used; traffic detours through Switch B.',
    );
    expect(en).not.toContain('Switch B – Switch C');
    expect(ja).toContain(
      'ルートは Switch B で、スパニングツリーは Switch A – Switch C のリンクを遮断しています。',
    );
    expect(ja).toContain('A → C を押すと');
  });
});

describe('TC-3241: with the loop already broken the brief says nothing is blocked', () => {
  it('names no blocked link and no ping to press', () => {
    const { en, ja } = stpCaption(
      markSpanningTreeLinks(
        withStp(buildStpDemoTopology(), 'switch-a', { disabledPortIds: ['ab'] }),
      ),
    );
    expect(en).toContain('Root is Switch A. No link is blocked');
    expect(en).not.toContain('Press');
    expect(ja).toContain('遮断しているリンクはありません');
  });
});
