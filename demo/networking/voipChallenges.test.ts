/** REQ-449/450 — the VoIP lesson's challenges, checked by the SIP/SDP, bandwidth and jitter-buffer models (TC-2986). */
import { describe, expect, it } from 'vitest';
import { bandwidth, jitterBuffer } from './voip';
import { voipChallenges, type VoipControls } from './voipChallenges';

/** The page's starting controls. */
const START: VoipControls = { callee: 'pcmu-only', packetMs: 20, bufferMs: 40 };
const challenge = (controls: Partial<VoipControls>, id: string) => {
  const found = voipChallenges({ ...START, ...controls }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2986: the VoIP challenges are reached by the settings the call, bandwidth and buffer models say reach them', () => {
  it('none is reached with the page’s starting controls', () => {
    expect(voipChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('refused-488: a G.722-only callee answers 488; an Opus + G.711 callee answers 200', () => {
    const reached = challenge({ callee: 'g722-only' }, 'refused-488');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'The offer lists Opus, G.711 µ-law; the callee supports only G.722',
    );
    expect(reached.why.ja).toContain('488 Not Acceptable Here');
    expect(challenge({ callee: 'both' }, 'refused-488').reached).toBe(false);
  });

  it('ethernet-budget: G.711 at 40 ms is 75.6 kbit/s with Ethernet; 20 ms is 87.2 and 10 ms is 110.4', () => {
    expect(bandwidth('pcmu', 40).ethernetKbps).toBe(75.6);
    const reached = challenge({ packetMs: 40 }, 'ethernet-budget');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('25 packets a second');
    expect(reached.why.en).toContain('75.6 kbit/s');
    expect(reached.why.en).toContain('20 ms: 87.2 kbit/s');
    expect(reached.why.ja).toContain('10 ms なら 110.4 kbit/s');
    expect(challenge({ packetMs: 10 }, 'ethernet-budget').reached).toBe(false);
  });

  it('loss-free-buffer: 52 ms loses nothing, 51 ms loses one packet, 60 ms is not the smallest', () => {
    expect(jitterBuffer(52).late).toHaveLength(0);
    expect(jitterBuffer(51).late).toHaveLength(1);
    const reached = challenge({ bufferMs: 52 }, 'loss-free-buffer');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('0 of 50 packets are late; with 51 ms, 1');
    expect(reached.why.en).toContain('#23');
    expect(reached.why.ja).toContain('口から耳までは 112 ms');
    expect(challenge({ bufferMs: 51 }, 'loss-free-buffer').reached).toBe(false);
    expect(challenge({ bufferMs: 60 }, 'loss-free-buffer').reached).toBe(false);
  });

  it('loss-free-buffer asks for an estimate of 52 ms, the model’s value, and names the shared 40 ms', () => {
    const estimate = challenge(START, 'loss-free-buffer').estimate;
    expect(estimate?.value).toBe(52);
    expect(challenge({ bufferMs: estimate!.value }, 'loss-free-buffer').reached).toBe(true);
    expect(estimate?.gap.en).toContain('The 40 ms every packet spends');
    expect(estimate?.gap.ja).toContain('40 ms かかるのは同じ');
    expect(challenge(START, 'refused-488').estimate).toBeUndefined();
  });
});
