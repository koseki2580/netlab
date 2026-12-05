/** REQ-449 — the RPKI lesson's challenges, checked by the origin-validation model (TC-3114). */
import { describe, expect, it } from 'vitest';
import { ROAS } from './rpki';
import { LOWER_HALF, UPPER_HALF, rpkiChallenges, type RpkiExplore } from './rpkiChallenges';

/** The page's initial settings. */
const START: RpkiExplore = {
  policy: 'accept-all',
  destination: LOWER_HALF,
  maxLength: ROAS[1]!.maxLength,
};
const byId = (state: RpkiExplore, id: string) => rpkiChallenges(state).find((c) => c.id === id)!;

describe('TC-3114: the RPKI challenges are reached only by the settings origin validation and forwarding accept', () => {
  it('none is reached in the initial state', () => {
    expect(rpkiChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('lower-half-to-holder: dropping Invalid sends 192.0.2.10 to the /24; the upper half instead is a near miss', () => {
    const reached = byId({ ...START, policy: 'drop-invalid' }, 'lower-half-to-holder');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('192.0.2.0/25 from AS64511 is Invalid');
    expect(reached.why.en).toContain('192.0.2.0/24 (Valid), towards AS64500');
    expect(reached.why.en).toContain('keeps 1 of 2 routes');
    expect(reached.why.ja).toContain('2 本中 1 本');
    expect(byId({ ...START, destination: UPPER_HALF }, 'lower-half-to-holder').reached).toBe(false);
  });

  it('holder-without-rov: with ROV off, 192.0.2.200 goes to the /24; with ROV on it is not this goal', () => {
    const reached = byId({ ...START, destination: UPPER_HALF }, 'holder-without-rov');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('covers only 192.0.2.0–192.0.2.127');
    expect(reached.why.en).toContain('the holder’s 192.0.2.0/24');
    expect(
      byId({ ...START, destination: UPPER_HALF, policy: 'drop-invalid' }, 'holder-without-rov')
        .reached,
    ).toBe(false);
  });

  it('exact-maxlength: /25 reaches it; /24 (the /25 Invalid) and /26 (the /26 Valid too) do not', () => {
    const reached = byId({ ...START, maxLength: 25 }, 'exact-maxlength');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('(25 ≤ 25): Valid');
    expect(reached.why.en).toContain('so it is Invalid');
    expect(byId({ ...START, maxLength: 24 }, 'exact-maxlength').reached).toBe(false);
    expect(byId({ ...START, maxLength: 26 }, 'exact-maxlength').reached).toBe(false);
  });
});
