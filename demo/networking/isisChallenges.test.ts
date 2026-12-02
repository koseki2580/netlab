/** REQ-449 — the IS-IS lesson's challenges, checked by the IS-IS model (TC-2962). */
import { describe, expect, it } from 'vitest';
import { START_LEVELS, isisChallenges, type IsisLevels } from './isisChallenges';

const challenge = (levels: IsisLevels, id: string) => {
  const found = isisChallenges(levels).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2962: the IS-IS challenges are reached by the levels the model says reach them', () => {
  it('none is reached with R1 and R5 both L1', () => {
    expect(isisChallenges(START_LEVELS).map((c) => c.reached)).toEqual([false, false]);
  });

  it('direct-link: R1 L2 and R5 L1/L2 go R1 → R5 at metric 10; R1 L2 with R5 still L1 goes via R2 and R4', () => {
    const reached = challenge({ r1: 'L2', r5: 'L1L2' }, 'direct-link');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R1 → R5, metric 10');
    expect(reached.why.en).toContain('adjacency: L2');
    expect(reached.why.ja).toContain('メトリック 10');
    expect(challenge({ r1: 'L2', r5: 'L1' }, 'direct-link').reached).toBe(false);
    expect(challenge({ r1: 'L1', r5: 'L1L2' }, 'direct-link').reached).toBe(false);
  });

  it('no-default: R1 L1/L2 with R5 L1 reaches R5 by Level 2 with no default; R1 L1 still has one; changing R5 too does not count', () => {
    const reached = challenge({ r1: 'L1L2', r5: 'L1' }, 'no-default');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('before, it defaulted to R2');
    expect(reached.why.en).toContain('metric 30, next hop R2');
    expect(reached.why.en).toContain('R1 → R2 → R4 → R5, metric 30');
    expect(reached.why.ja).toContain('R1 → R2 → R4 → R5、メトリック 30');
    expect(challenge(START_LEVELS, 'no-default').reached).toBe(false);
    expect(challenge({ r1: 'L1', r5: 'L2' }, 'no-default').reached).toBe(false);
    expect(challenge({ r1: 'L2', r5: 'L2' }, 'no-default').reached).toBe(false);
  });
});
