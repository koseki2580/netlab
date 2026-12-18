/** REQ-385 — spine-leaf fabrics: counted paths, hops and capacity (TC-1890, TC-1891). */
import { describe, expect, it } from 'vitest';
import {
  capacityLeftPct,
  leafToLeafHops,
  leafToLeafPaths,
  links,
  oversubscription,
  uplinkGbps,
} from './spineLeaf';

describe('TC-1890: any two leaves are three switches apart, however large the fabric', () => {
  it('2×2, 8×4 and 32×6 fabrics: three hops; one path per spine; leaves × spines links', () => {
    for (const [leaves, spines] of [
      [2, 2],
      [8, 4],
      [32, 6],
    ] as const) {
      const fabric = { leaves, spines, failed: 0 };
      expect(leafToLeafHops(fabric)).toBe(3);
      expect(leafToLeafPaths(fabric)).toBe(spines);
      expect(links(fabric)).toBe(leaves * spines);
    }
  });
});

describe('TC-1891: a failed spine takes a share of capacity, not connectivity', () => {
  it('one of four spines down: 75 % left, 300 Gbit/s, oversubscription 3:1 becomes 4:1', () => {
    const healthy = { leaves: 8, spines: 4, failed: 0 };
    const hurt = { ...healthy, failed: 1 };
    expect(oversubscription(healthy)).toBe(3);
    expect(capacityLeftPct(hurt)).toBe(75);
    expect(uplinkGbps(hurt)).toBe(300);
    expect(oversubscription(hurt)).toBe(4);
    expect(leafToLeafHops(hurt)).toBe(3);
    expect(leafToLeafPaths(hurt)).toBe(3);
  });
  it('with every spine down the leaves are cut off', () => {
    expect(leafToLeafHops({ leaves: 8, spines: 2, failed: 2 })).toBeNull();
  });
});

describe('TC-3724: modulo-N moves (N − 1)/N of the flows, whichever spine fails (REQ-725, RFC 2992 §3)', () => {
  it('12 flows over 4 spines: 9 move for every failed spine', async () => {
    const { rehash, HASH_VALUES } = await import('./spineLeaf');
    expect(HASH_VALUES).toBe(12);
    for (const failed of [0, 1, 2, 3]) {
      const flows = rehash(4, failed, 'modulo');
      expect(flows).toHaveLength(12);
      expect(flows.filter((f) => f.moved)).toHaveLength(9);
      expect(flows.every((f) => f.after !== failed)).toBe(true);
    }
  });
});

describe('TC-3725: hash-threshold moves between 1/4 and 1/2 (REQ-725, RFC 2992 §2.2)', () => {
  it('S1..S4 failed: 6, 4, 4, 6 of 12, as [K(K−1) + (N−K)(N−K+1)] / 2N(N−1) gives', async () => {
    const { rehash } = await import('./spineLeaf');
    const moved = [0, 1, 2, 3].map(
      (failed) => rehash(4, failed, 'threshold').filter((f) => f.moved).length,
    );
    expect(moved).toEqual([6, 4, 4, 6]);
    const n = 4;
    const rfc = [1, 2, 3, 4].map(
      (k) => ((k * (k - 1) + (n - k) * (n - k + 1)) / (2 * n * (n - 1))) * 12,
    );
    expect(moved).toEqual(rfc);
    // The flows that were on the failed spine always move.
    const flows = rehash(4, 1, 'threshold');
    expect(flows.filter((f) => f.before === 1).every((f) => f.moved)).toBe(true);
  });
});
