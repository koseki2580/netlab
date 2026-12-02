/** REQ-449 — the OSPF areas lesson's challenges, checked by the simulator's DR election (TC-2968). */
import { describe, expect, it } from 'vitest';
import { ospfAreasChallenges } from './ospfAreasChallenges';
import { initialLan, lanRestarted, lanToggled, type LanState } from './ospfAreasLesson';

const after = (...steps: string[]): LanState =>
  steps.reduce(
    (lan, step) => (step === 'restart' ? lanRestarted() : lanToggled(lan, step)),
    initialLan(),
  );
const challenge = (lan: LanState, id: string) => {
  const found = ospfAreasChallenges(lan).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2968: the OSPF DR/BDR challenges are reached by the LAN changes the election says reach them', () => {
  it('none is reached at the start (R7 stopped, DR R2, BDR R3)', () => {
    expect(ospfAreasChallenges(initialLan()).map((c) => c.reached)).toEqual([false, false]);
  });

  it('r7-dr: a restart makes R7 (255) DR; so does stopping R2 and R3 under it and starting them again; starting R7 alone leaves R2', () => {
    const reached = challenge(after('restart'), 'r7-dr');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'DR R7 (priority 255, router ID 7.7.7.7), BDR R2 (priority 100)',
    );
    expect(reached.why.ja).toContain('プライオリティ 255');
    expect(challenge(after('r7', 'r2', 'r3', 'r2', 'r3'), 'r7-dr').reached).toBe(true);
    expect(challenge(after('r7'), 'r7-dr').reached).toBe(false);
    // R7 DR but R2 and R3 still stopped is a near miss.
    expect(challenge(after('r7', 'r2', 'r3'), 'r7-dr').reached).toBe(false);
  });

  it('r1-bdr: stopping R2 then starting R2 and R7 keeps R1 (1) as BDR; with R2 still stopped it does not count', () => {
    const reached = challenge(after('r2', 'r2', 'r7'), 'r1-bdr');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('BDR R1 with priority 1');
    expect(reached.why.en).toContain('R2 100');
    expect(reached.why.en).toContain('R7 255');
    expect(reached.why.ja).toContain('プライオリティ 1 の R1');
    expect(challenge(after('r2'), 'r1-bdr').reached).toBe(false);
    expect(challenge(after('restart'), 'r1-bdr').reached).toBe(false);
  });
});
