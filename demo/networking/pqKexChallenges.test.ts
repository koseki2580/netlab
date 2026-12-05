/** REQ-449, REQ-450 — the post-quantum key-exchange lesson's challenges, checked by the pqKex model (TC-3126). */
import { describe, expect, it } from 'vitest';
import { CLIENT_HELLO_REST } from './pqKex';
import { HYBRID_LARGEST_REST, pqKexChallenges } from './pqKexChallenges';

const challenge = (rest: number, id: string) => {
  const found = pqKexChallenges(rest).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3126: the post-quantum challenges are reached by the ClientHello size the model says reaches them', () => {
  it('none is reached at a typical browser’s 480 B', () => {
    expect(pqKexChallenges(CLIENT_HELLO_REST).map((c) => c.reached)).toEqual([false, false]);
  });

  it('hybrid-one-segment: 244 B makes 1460 B, one segment; 248 B makes 1464 B; 240 B is not the largest', () => {
    const reached = challenge(244, 'hybrid-one-segment');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('is 1460 B');
    expect(reached.why.en).toContain('1464 B, two segments');
    expect(reached.why.ja).toContain('1460 B');
    expect(challenge(248, 'hybrid-one-segment').reached).toBe(false);
    expect(challenge(240, 'hybrid-one-segment').reached).toBe(false);
  });

  it('mlkem-fits-hybrid-not: 260 B fits ML-KEM (1444 B) but not the hybrid (1476 B); 244 B and 280 B do not', () => {
    const reached = challenge(260, 'mlkem-fits-hybrid-not');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1444 B');
    expect(reached.why.en).toContain('1476 B');
    expect(reached.why.en).toContain('from 245 B to 276 B');
    expect(reached.why.ja).toContain('32 B');
    expect(challenge(244, 'mlkem-fits-hybrid-not').reached).toBe(false);
    expect(challenge(280, 'mlkem-fits-hybrid-not').reached).toBe(false);
  });

  it('the estimate (REQ-450) asks for 244 B, the rest that reaches the first goal, and names X25519’s 32 B', () => {
    const estimate = challenge(CLIENT_HELLO_REST, 'hybrid-one-segment').estimate;
    expect(HYBRID_LARGEST_REST).toBe(244);
    expect(estimate?.value).toBe(244);
    expect(estimate?.tolerance).toBe(4);
    expect(challenge(estimate!.value, 'hybrid-one-segment').reached).toBe(true);
    expect(estimate?.gap.en).toContain('1460 − 1216 = 244 B');
    expect(estimate?.gap.en).toContain('276 B');
    expect(challenge(CLIENT_HELLO_REST, 'mlkem-fits-hybrid-not').estimate).toBeUndefined();
  });
});
