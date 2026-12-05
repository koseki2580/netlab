/** REQ-449, REQ-450 — the MPLS-TE lesson's challenges, checked by CSPF (TC-3096, TC-3097). */
import { describe, expect, it } from 'vitest';
import { cspfPlacement, lspRequests } from './mplsTe';
import { LARGEST_PLACED_GBPS, START_LSP3_GBPS, mplsTeChallenges } from './mplsTeChallenges';

const challenge = (gbps: number, id: string) => {
  const found = mplsTeChallenges(gbps).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};
const lsp3Route = (gbps: number) =>
  cspfPlacement(lspRequests(gbps)).placements[2]!.path?.routers.join('-') ?? 'refused';

describe('TC-3096: the MPLS-TE challenges are reached by the LSP 3 sizes CSPF says reach them', () => {
  it('none is reached at the starting 4 Gbit/s', () => {
    expect(mplsTeChallenges(START_LSP3_GBPS).map((c) => c.reached)).toEqual([false, false]);
  });

  it('share-lsp2: 5 Gbit/s joins LSP 2 on A-C-Z; 4 stays on A-B-Z and 6 goes to A-E-Z', () => {
    expect(lsp3Route(5)).toBe('A-C-Z');
    const reached = challenge(5, 'share-lsp2');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('left 4 Gbit/s on A→B→Z, less than 5');
    expect(reached.why.en).toContain('left 5 Gbit/s on A→C→Z');
    expect(reached.why.en).toContain('metric 30');
    expect(reached.why.ja).toContain('5 Gbit/s');
    expect(challenge(4, 'share-lsp2').reached).toBe(false);
    expect(challenge(6, 'share-lsp2').reached).toBe(false);
  });

  it('largest-placed: 6 Gbit/s fits on A-E-Z and 7 is refused; 5 is not the largest', () => {
    expect(lsp3Route(6)).toBe('A-E-Z');
    expect(lsp3Route(7)).toBe('refused');
    const reached = challenge(6, 'largest-placed');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('6 Gbit/s fits on A→E→Z');
    expect(reached.why.en).toContain('At 7 Gbit/s');
    expect(reached.why.ja).toContain('A→E→Z');
    expect(challenge(7, 'largest-placed').reached).toBe(false);
    expect(challenge(5, 'largest-placed').reached).toBe(false);
    expect(challenge(8, 'largest-placed').reached).toBe(false);
  });
});

describe('TC-3097: the MPLS-TE find-the-size challenge asks for an estimate whose value is CSPF’s reaching size', () => {
  it('largest-placed asks for 6 Gbit/s, the size that reaches it, and names each path’s narrowest leftover', () => {
    const estimate = challenge(START_LSP3_GBPS, 'largest-placed').estimate;
    expect(estimate?.value).toBe(LARGEST_PLACED_GBPS);
    expect(LARGEST_PLACED_GBPS).toBe(6);
    expect(challenge(estimate!.value, 'largest-placed').reached).toBe(true);
    expect(estimate?.tolerance).toBe(0);
    expect(estimate?.gap.en).toContain('A→E→Z: 6, A→C→Z: 5, A→B→Z: 4');
    expect(estimate?.gap.ja).toContain('A→E→Z: 6');
  });

  it('only the find-the-value challenge has an estimate', () => {
    expect(
      mplsTeChallenges(START_LSP3_GBPS)
        .filter((c) => c.estimate)
        .map((c) => c.id),
    ).toEqual(['largest-placed']);
  });
});
