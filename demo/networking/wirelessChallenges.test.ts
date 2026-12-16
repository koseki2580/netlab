/** REQ-449/450 — the wireless lesson's challenges, checked by the radio model (TC-2980). */
import { describe, expect, it } from 'vitest';
import { WirelessLinkController } from '../../src/layers/l1-physical/wireless/WirelessLinkController';
import { WIRELESS, wirelessChallenges } from './wirelessChallenges';

const radio = new WirelessLinkController(WIRELESS);
const challenge = (distance: number, id: string) => {
  const found = wirelessChallenges(distance).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2980: the wireless challenges are reached at the distances the radio model says, and their estimates ask for those distances', () => {
  it('none is reached at the starting 20 m', () => {
    expect(wirelessChallenges(20).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('zero-loss-edge: 176 m still shows 0%, 177 m shows 1%, and 170 m is not the farthest', () => {
    expect(radio.lossPctForDistance(176)).toBe(0);
    expect(radio.lossPctForDistance(177)).toBe(1);
    const reached = challenge(176, 'zero-loss-edge');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('-65.09 dBm');
    expect(reached.why.en).toContain('At 177 m it is -65.14 dBm: 1%');
    expect(reached.why.ja).toContain('177 m では -65.14 dBm で 1%');
    expect(challenge(177, 'zero-loss-edge').reached).toBe(false);
    expect(challenge(170, 'zero-loss-edge').reached).toBe(false);
  });

  it('six-db: 100 m is 6.02 dB above 200 m; 99 m and 101 m are not 6.0 dB', () => {
    const reached = challenge(100, 'six-db');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('6.02 dB above -66.20 dBm at 200 m');
    expect(reached.why.ja).toContain('6.02 dB 強く');
    expect(challenge(99, 'six-db').reached).toBe(false);
    expect(challenge(101, 'six-db').reached).toBe(false);
  });

  it('both find-the-distance challenges ask for the model’s reaching distance and name the logarithm', () => {
    const edge = challenge(20, 'zero-loss-edge').estimate;
    expect(edge?.value).toBe(176);
    expect(challenge(edge!.value, 'zero-loss-edge').reached).toBe(true);
    expect(edge?.gap.en).toContain('≈ 174 m');
    expect(edge?.gap.ja).toContain('対数');
    const six = challenge(20, 'six-db').estimate;
    expect(six?.value).toBe(100);
    expect(challenge(six!.value, 'six-db').reached).toBe(true);
    expect(six?.gap.en).toContain('four times the power');
  });

  it('at the far end of the control no explanation names a distance past it', () => {
    for (const c of wirelessChallenges(300)) {
      expect(c.why.en).not.toContain('301 m');
      expect(c.why.en).not.toContain('undefined');
    }
  });
});

describe('TC-3587: both hidden stations get through only by the CTS', () => {
  const reached = (bHearsA: boolean, rtsCts: boolean, carrierSense = true) =>
    wirelessChallenges(20, { bHearsA, rtsCts, carrierSense }).find(
      (c) => c.id === 'hidden-but-through',
    )!.reached;

  it('is reached by RTS/CTS while B still cannot hear A, and by nothing else', () => {
    expect(wirelessChallenges(20).find((c) => c.id === 'hidden-but-through')!.reached).toBe(false);
    expect(reached(false, true)).toBe(true);
    expect(reached(false, false)).toBe(false);
    expect(reached(true, false)).toBe(false);
    expect(reached(false, true, false)).toBe(false);
  });
});
