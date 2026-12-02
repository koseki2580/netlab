/** REQ-449/450 — the modern Wi-Fi lesson's challenges, checked by the airtime and channel models (TC-2984). */
import { describe, expect, it } from 'vitest';
import { airtime } from './modernWifi';
import { modernWifiChallenges, type ModernWifiControls } from './modernWifiChallenges';

/** The page's starting controls: 30 phones, 200 B, the US. */
const START: ModernWifiControls = { clients: 30, bytes: 200, region: 'us' };
const challenge = (controls: Partial<ModernWifiControls>, id: string) => {
  const found = modernWifiChallenges({ ...START, ...controls }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2984: the modern Wi-Fi challenges are reached by the settings the airtime and channel models say reach them', () => {
  it('none is reached with the page’s starting controls', () => {
    expect(modernWifiChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('fourth-transmission: 28 phones need 4 OFDMA transmissions, 27 need 3, and 30 is not the fewest', () => {
    expect(airtime('ofdma', 28, 200).transmissions).toBe(4);
    const reached = challenge({ clients: 28 }, 'fourth-transmission');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('28 phones need 4 transmissions and 27 need 3');
    expect(reached.why.ja).toContain('27 台なら 3 回');
    expect(challenge({ clients: 27 }, 'fourth-transmission').reached).toBe(false);
    expect(challenge({ clients: 30 }, 'fourth-transmission').reached).toBe(false);
  });

  it('fourth-transmission asks for an estimate of 28 phones, the model’s value, and names 3 × 9 = 27', () => {
    const estimate = challenge(START, 'fourth-transmission').estimate;
    expect(estimate?.value).toBe(28);
    expect(challenge({ clients: estimate!.value }, 'fourth-transmission').reached).toBe(true);
    expect(estimate?.gap.en).toContain('carry 27 phones');
    expect(estimate?.gap.ja).toContain('27 台まで');
  });

  it('rate-beats-ofdma: one phone saves 8 µs by rate and 0 by OFDMA; two phones at 1500 B still favour OFDMA', () => {
    const reached = challenge({ clients: 1 }, 'rate-beats-ofdma');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('twice the rate saves 8 µs and OFDMA saves 0 µs');
    expect(reached.why.ja).toContain('OFDMA で 0 µs');
    expect(challenge({ clients: 2, bytes: 1500 }, 'rate-beats-ofdma').reached).toBe(false);
  });

  it('one-widest: Japan’s 480 MHz holds one 320 MHz channel; the US’s 1180 MHz holds 3', () => {
    const reached = challenge({ region: 'jp' }, 'one-widest');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('spans 480 MHz, so 1 × 320 MHz fits');
    expect(reached.why.en).toContain('1180 MHz: 3');
    expect(reached.why.ja).toContain('日本では 6 GHz 帯のチャネル配置が 480 MHz');
    expect(challenge({ region: 'us' }, 'one-widest').reached).toBe(false);
  });
});
