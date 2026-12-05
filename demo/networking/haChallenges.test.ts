/** REQ-449/450 — the gateway-HA lesson's challenge (TC-3103, TC-3104). */
import { describe, expect, it } from 'vitest';
import { haChallenges, haMaster, type HaChallengeState } from './haChallenges';

/** The lesson as it opens: R2 at 110, R1 up. */
const INITIAL: HaChallengeState = { r2Priority: 110, r1Down: false };

const takeover = (state: HaChallengeState) => {
  const found = haChallenges(state).find((c) => c.id === 'r2-takes-over');
  if (!found) throw new Error('no challenge r2-takes-over');
  return found;
};

describe('TC-3103: the gateway-HA challenge is reached only when the VRRP election makes R2 master at the lowest priority', () => {
  it('is not reached as the lesson opens: R1 is master', () => {
    expect(haMaster(INITIAL.r2Priority, false)?.nodeId).toBe('r1');
    expect(haChallenges(INITIAL).map((c) => c.reached)).toEqual([false]);
  });

  it('is reached at 150, where R2 ties R1 and wins by its higher address', () => {
    const reaching = { ...INITIAL, r2Priority: 150 };
    expect(haMaster(150, false)?.nodeId).toBe('r2');
    expect(takeover(reaching).reached).toBe(true);
    expect(takeover(reaching).why.en).toContain('R2’s 10.10.0.3 beats R1’s 10.10.0.2');
    expect(takeover(reaching).why.en).toContain('At 149, R1 stays master');
    expect(takeover(reaching).why.ja).toContain('149 なら R1 がマスタのまま');
  });

  it('near misses: 149 keeps R1; 151 works but is not the lowest; R1 down is not the goal', () => {
    expect(takeover({ ...INITIAL, r2Priority: 149 }).reached).toBe(false);
    expect(takeover({ ...INITIAL, r2Priority: 151 }).reached).toBe(false);
    expect(takeover({ r2Priority: 110, r1Down: true }).reached).toBe(false);
    expect(takeover({ r2Priority: 150, r1Down: true }).reached).toBe(false);
  });
});

describe('TC-3104: the gateway-HA find-the-priority challenge asks for an estimate whose value is the election’s reaching priority', () => {
  it('asks for 150, and 150 reaches the goal', () => {
    const estimate = takeover(INITIAL).estimate;
    expect(estimate?.value).toBe(150);
    expect(estimate?.tolerance).toBe(0);
    expect(takeover({ ...INITIAL, r2Priority: estimate!.value }).reached).toBe(true);
    // The naive "one more than R1" (151) misses the tie rule.
    expect(estimate?.gap.en).toContain('A tie is enough');
    expect(estimate?.gap.ja).toContain('同点で足ります');
  });
});
