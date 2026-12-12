/**
 * TC-3455..TC-3458 — the spanning-tree lesson's priorities are 802.1D-2004's
 * (REQ-609), and the BPDU exchange it steps through before naming the root
 * (REQ-610) follows the tree the simulator computed: every switch first
 * claims root, then the root's BPDU, then each other switch's on its
 * designated ports; each blocked port is named with the BPDU that beat it.
 */
import { describe, expect, it } from 'vitest';
import { buildTopology, DEFAULT_PRIORITIES, type SwitchId } from './StpLoopDemo';
import { bpduExchange, STP_PRIORITIES } from './stpBpdu';

const NO_SHUT: Record<SwitchId, string[]> = { 'switch-a': [], 'switch-b': [], 'switch-c': [] };

const A = '4096/02:00:00:0a:00:01';
const B = '32768/02:00:00:0b:00:01';
const C = '32768/02:00:00:0c:00:01';

describe('TC-3455: the priorities a learner can choose', () => {
  it('are 0 to 61440 in steps of 4096, sixteen values', () => {
    expect(STP_PRIORITIES).toHaveLength(16);
    expect(STP_PRIORITIES[0]).toBe(0);
    expect(STP_PRIORITIES[15]).toBe(61440);
    expect(STP_PRIORITIES.every((value) => value % 4096 === 0)).toBe(true);
    expect(STP_PRIORITIES).toContain(DEFAULT_PRIORITIES['switch-a']);
    expect(STP_PRIORITIES).toContain(DEFAULT_PRIORITIES['switch-b']);
  });
});

describe('TC-3456: the lesson’s own triangle (A at 4096)', () => {
  const exchange = bpduExchange(buildTopology(DEFAULT_PRIORITIES, NO_SHUT));

  it('every switch claims root, then A’s BPDU, then B’s to C', () => {
    expect(exchange.bpdus).toEqual([
      {
        claim: true,
        from: 'Switch A',
        to: ['Switch B', 'Switch C'],
        rootId: A,
        cost: 0,
        sender: A,
      },
      {
        claim: true,
        from: 'Switch B',
        to: ['Switch A', 'Switch C'],
        rootId: B,
        cost: 0,
        sender: B,
      },
      {
        claim: true,
        from: 'Switch C',
        to: ['Switch A', 'Switch B'],
        rootId: C,
        cost: 0,
        sender: C,
      },
      {
        claim: false,
        from: 'Switch A',
        to: ['Switch B', 'Switch C'],
        rootId: A,
        cost: 0,
        sender: A,
      },
      { claim: false, from: 'Switch B', to: ['Switch C'], rootId: A, cost: 19, sender: B },
    ]);
  });

  it('elects A and blocks C’s port to B, beaten by B’s BPDU', () => {
    expect(exchange.root).toBe('Switch A');
    expect(exchange.blocked).toEqual([
      {
        at: 'Switch C',
        toward: 'Switch B',
        beatenBy: {
          claim: false,
          from: 'Switch B',
          to: ['Switch C'],
          rootId: A,
          cost: 19,
          sender: B,
        },
        ownCost: 19,
        ownSender: C,
      },
    ]);
  });
});

describe('TC-3457: Switch C at priority 0', () => {
  const exchange = bpduExchange(buildTopology({ ...DEFAULT_PRIORITIES, 'switch-c': 0 }, NO_SHUT));

  it('C’s BPDU follows the claims, and B blocks on the A – B link', () => {
    const c0 = '0/02:00:00:0c:00:01';
    expect(exchange.root).toBe('Switch C');
    expect(exchange.bpdus.slice(3)).toEqual([
      {
        claim: false,
        from: 'Switch C',
        to: ['Switch A', 'Switch B'],
        rootId: c0,
        cost: 0,
        sender: c0,
      },
      { claim: false, from: 'Switch A', to: ['Switch B'], rootId: c0, cost: 19, sender: A },
    ]);
    expect(exchange.blocked.map((port) => [port.at, port.toward])).toEqual([
      ['Switch B', 'Switch A'],
    ]);
  });
});

describe('TC-3458: Switch A’s port to C shut', () => {
  const exchange = bpduExchange(
    buildTopology(DEFAULT_PRIORITIES, { ...NO_SHUT, 'switch-a': ['ac'] }),
  );

  it('no BPDU crosses A – C and nothing is blocked', () => {
    expect(exchange.bpdus.map((bpdu) => [bpdu.from, bpdu.to])).toEqual([
      ['Switch A', ['Switch B']],
      ['Switch B', ['Switch A', 'Switch C']],
      ['Switch C', ['Switch B']],
      ['Switch A', ['Switch B']],
      ['Switch B', ['Switch C']],
    ]);
    expect(exchange.bpdus[4]?.cost).toBe(19);
    expect(exchange.blocked).toEqual([]);
  });
});
