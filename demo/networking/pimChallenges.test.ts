/** REQ-449 — The PIM lesson's challenges, checked by its model (TC-2978). */
import { describe, expect, it } from 'vitest';
import { pimChallenges, type PimChallengeState } from './pimChallenges';

/** The lesson's controls when the trees first appear. */
const INITIAL: PimChallengeState = { rp: 'R3', rpfRouter: 'R5', rpfFrom: 'R3' };

const challenge = (state: Partial<PimChallengeState>, id: string) =>
  pimChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

describe('TC-2978: the PIM challenges are reached only by settings the PIM model says reach them', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(pimChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['rp-on-the-way', false],
      ['rpf-differs', false],
    ]);
  });

  it('an RP on R4 gives R5 (5 ms) and R7 (6 ms) their shortest delay already; R6 helps only R6', () => {
    const reached = challenge({ rp: 'R4' }, 'rp-on-the-way');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R5 (R1 → R4 → R5, 5 ms)');
    expect(reached.why.en).toContain('R7 (R1 → R4 → R7, 6 ms)');
    expect(reached.why.ja).toContain('R5 と R7');
    expect(challenge({ rp: 'R6' }, 'rp-on-the-way').reached).toBe(false);
  });

  it('R5 from R4 passes the source check and fails the RP (R3) check; the reverse, from R3, does not count', () => {
    const reached = challenge({ rpfFrom: 'R4' }, 'rpf-differs');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'R5 reaches the source R1 through R4, but the RP R3 through R3',
    );
    expect(reached.why.ja).toContain('R3 からしか受け取りません');
    expect(challenge({ rpfFrom: 'R3' }, 'rpf-differs').reached).toBe(false);
    // On the RP itself there is no shared-tree RPF neighbour to compare with.
    expect(challenge({ rpfRouter: 'R3', rpfFrom: 'R2' }, 'rpf-differs').reached).toBe(false);
  });
});
