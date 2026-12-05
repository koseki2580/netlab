/** REQ-449 — the NAT-traversal lesson's challenges (TC-3106). */
import { describe, expect, it } from 'vitest';
import { natTraversalChallenges, type NatTraversalChallengeState } from './natTraversalChallenges';

/** The lab as it opens: A symmetric, B port-restricted cone, 2,000 kbit/s. */
const INITIAL: NatTraversalChallengeState = {
  natA: 'symmetric',
  natB: 'port-restricted-cone',
  bitrate: 2000,
};

const challenge = (state: NatTraversalChallengeState, id: string) => {
  const found = natTraversalChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3106: the NAT-traversal challenges are reached only by NAT pairs the ICE model says reach them', () => {
  it('no challenge is reached in the lab’s initial pair (relayed, A symmetric)', () => {
    expect(natTraversalChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false]);
  });

  it('direct-change-b: a restricted cone B lets A’s new port in, so the call goes direct', () => {
    const reaching = { ...INITIAL, natB: 'restricted-cone' as const };
    expect(challenge(reaching, 'direct-change-b').reached).toBe(true);
    expect(challenge(reaching, 'direct-change-b').why.en).toContain('198.51.100.1:40001');
    expect(challenge(reaching, 'direct-change-b').why.en).toContain('filters ADF');
    expect(challenge(reaching, 'direct-change-b').why.en).toContain('40 ms round trip');
    expect(challenge(reaching, 'direct-change-b').why.ja).toContain('198.51.100.1:40001');
    // A full cone B works too.
    expect(challenge({ ...INITIAL, natB: 'full-cone' }, 'direct-change-b').reached).toBe(true);
    // Near miss: a symmetric B still needs the relay.
    expect(challenge({ ...INITIAL, natB: 'symmetric' }, 'direct-change-b').reached).toBe(false);
    // Changing A instead is not the goal.
    expect(challenge({ ...INITIAL, natA: 'port-restricted-cone' }, 'direct-change-b').reached).toBe(
      false,
    );
  });

  it('relay-without-symmetric-a: port-restricted A with symmetric B needs the relay', () => {
    const reaching = {
      ...INITIAL,
      natA: 'port-restricted-cone' as const,
      natB: 'symmetric' as const,
    };
    expect(challenge(reaching, 'relay-without-symmetric-a').reached).toBe(true);
    const why = challenge(reaching, 'relay-without-symmetric-a').why;
    expect(why.en).toContain('B’s NAT maps APDM');
    expect(why.en).toContain('sends from 203.0.113.1:50001');
    expect(why.en).toContain('filters APDF');
    expect(why.en).toContain('4000 kbit/s');
    expect(why.ja).toContain('203.0.113.1:50001');
    // Near miss: a restricted cone A lets B's new port in, so the call is direct.
    expect(
      challenge({ ...reaching, natA: 'restricted-cone' }, 'relay-without-symmetric-a').reached,
    ).toBe(false);
  });
});
