/** REQ-449, REQ-450 — the EIGRP lesson's challenges, checked by the DUAL model (TC-2960). */
import { describe, expect, it } from 'vitest';
import { select, topologyTable, withCtoN } from './eigrp';
import { C_COST_RANGE, HIGHEST_BACKUP_COST, eigrpChallenges } from './eigrpChallenges';

const challenge = (cost: number, id: string) => {
  const found = eigrpChallenges(cost).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2960: the EIGRP challenges are reached by the C costs the DUAL model says reach them', () => {
  it('none is reached at the starting cost 30', () => {
    expect(eigrpChallenges(C_COST_RANGE.start).map((c) => c.reached)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('highest-backup: 29 makes C a backup (29 < 30); 30 is not below the FD; 28 is not the highest', () => {
    const reached = challenge(29, 'highest-backup');
    expect(reached.reached).toBe(true);
    expect(select(topologyTable(withCtoN(29))).feasibleSuccessors.map((r) => r.id)).toContain('C');
    expect(reached.why.en).toContain('reports 29, below R1’s feasible distance 30');
    expect(reached.why.en).toContain('At 30, C would report 30');
    expect(reached.why.ja).toContain('C の報告は 29');
    expect(challenge(30, 'highest-backup').reached).toBe(false);
    expect(challenge(28, 'highest-backup').reached).toBe(false);
    // At 25 C is the successor itself, not a backup.
    expect(challenge(25, 'highest-backup').reached).toBe(false);
  });

  it('highest-backup asks for an estimate whose value is the model’s reaching cost, 29', () => {
    const estimate = challenge(C_COST_RANGE.start, 'highest-backup').estimate;
    expect(estimate?.value).toBe(HIGHEST_BACKUP_COST);
    expect(HIGHEST_BACKUP_COST).toBe(29);
    expect(challenge(estimate!.value, 'highest-backup').reached).toBe(true);
    expect(estimate?.gap.en).toContain('R1’s link to C (4)');
    expect(estimate?.gap.ja).toContain('（4）');
  });

  it('everyone-backs-up: 25 makes C the successor at FD 29 with A, B and D all below it; 24 drops B; 26 leaves A the successor', () => {
    const reached = challenge(25, 'everyone-backs-up');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('the FD is 29');
    expect(reached.why.en).toContain('B reports 28 < 29');
    expect(reached.why.en).toContain('At 26, C’s total 30 no longer beats A’s 30');
    expect(reached.why.ja).toContain('B の報告は 28 < 29');
    expect(challenge(24, 'everyone-backs-up').reached).toBe(false);
    expect(challenge(26, 'everyone-backs-up').reached).toBe(false);
  });

  it('poisoned: at 34 C’s path back through R1 (4 + 30) is no worse, so C reports ∞; at 33 it does not', () => {
    const reached = challenge(34, 'poisoned');
    expect(reached.reached).toBe(true);
    expect(topologyTable(withCtoN(34)).find((r) => r.id === 'C')!.rd).toBe(Infinity);
    expect(reached.why.en).toContain('4 + 30 = 34');
    expect(reached.why.ja).toContain('4 + 30 = 34');
    expect(challenge(33, 'poisoned').reached).toBe(false);
  });
});
