/** REQ-449, REQ-450 — the PPPoE lesson's challenges, checked by the transfer model (TC-3090, TC-3091). */
import { describe, expect, it } from 'vitest';
import { transfer, type TransferSetup } from './pppoe';
import {
  ASKED_PAGE_BYTES,
  LARGEST_THROUGH_BLACK_HOLE,
  START_SETUP,
  pppoeChallenges,
} from './pppoeChallenges';

const challenge = (setup: TransferSetup, id: string) => {
  const found = pppoeChallenges(setup).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3090: the PPPoE challenges are reached by the settings the transfer model says reach them', () => {
  it('none is reached in the lesson’s starting state (no clamp, ICMP dropped, 10,000 B)', () => {
    expect(pppoeChallenges(START_SETUP).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('clamp-fixes: clamping loads the 10,000-byte page through the filter; a smaller page without clamping is not it', () => {
    const setup = { ...START_SETUP, clamp: true };
    expect(transfer(setup).completed).toBe(true);
    const reached = challenge(setup, 'clamp-fixes');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('MSS 1452');
    expect(reached.why.en).toContain('1492-byte packets');
    expect(reached.why.en).toContain('9 would be dropped');
    expect(reached.why.ja).toContain('MSS 1452');
    // Near misses: the firewall turned off instead, or the page shrunk.
    expect(challenge({ ...START_SETUP, icmpFiltered: false }, 'clamp-fixes').reached).toBe(false);
    expect(challenge({ ...START_SETUP, responseBytes: 1000 }, 'clamp-fixes').reached).toBe(false);
  });

  it('pmtud-fixes: letting ICMP through loads the page without clamping, one round trip later', () => {
    const setup = { ...START_SETUP, icmpFiltered: false };
    const reached = challenge(setup, 'pmtud-fixes');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1500 bytes were dropped');
    expect(reached.why.en).toContain('carries 1492 bytes');
    expect(reached.why.en).toContain('at most 1492 bytes');
    expect(reached.why.ja).toContain('1492 バイト');
    // Near misses: clamping (no PMTUD needed), and the start (ICMP still dropped).
    expect(challenge({ ...START_SETUP, clamp: true }, 'pmtud-fixes').reached).toBe(false);
    expect(challenge(START_SETUP, 'pmtud-fixes').reached).toBe(false);
  });

  it('largest-through: 1000 B loads through the black hole and 1500 B does not; 500 B is not the largest', () => {
    const setup = { ...START_SETUP, responseBytes: 1000 };
    const reached = challenge(setup, 'largest-through');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('one 1040-byte packet');
    expect(reached.why.en).toContain('1500-byte packet');
    expect(reached.why.ja).toContain('1040 バイト');
    expect(challenge({ ...START_SETUP, responseBytes: 1500 }, 'largest-through').reached).toBe(
      false,
    );
    expect(challenge({ ...START_SETUP, responseBytes: 500 }, 'largest-through').reached).toBe(
      false,
    );
    expect(
      challenge({ ...setup, clamp: true }, 'largest-through').reached,
      'clamping is not the black hole',
    ).toBe(false);
  });
});

describe('TC-3091: the PPPoE find-the-page challenge asks for an estimate whose value is the model’s reaching size', () => {
  it('largest-through asks for 1000 bytes, the size that reaches it, and names the 40 header bytes and the 1492 link', () => {
    const estimate = challenge(START_SETUP, 'largest-through').estimate;
    expect(estimate?.value).toBe(LARGEST_THROUGH_BLACK_HOLE);
    expect(LARGEST_THROUGH_BLACK_HOLE).toBe(1000);
    expect(
      challenge({ ...START_SETUP, responseBytes: estimate!.value }, 'largest-through').reached,
    ).toBe(true);
    expect(estimate?.tolerance).toBe(0);
    expect(estimate?.gap.en).toContain('1492 − 40 = 1452');
    expect(estimate?.gap.en).toContain('1500-byte packet');
    expect(estimate?.gap.ja).toContain('1492 − 40 = 1452');
  });

  it('only the find-the-value challenge has an estimate', () => {
    const withEstimate = pppoeChallenges(START_SETUP)
      .filter((c) => c.estimate)
      .map((c) => c.id);
    expect(withEstimate).toEqual(['largest-through']);
    expect(ASKED_PAGE_BYTES).toBe(10_000);
  });
});
