/** REQ-449 — the lossless data-centre lesson's challenges, checked by the PFC simulation (TC-2632). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, simulate } from './losslessDc';
import { losslessDcChallenges, type HeadroomSetting } from './losslessDcChallenges';

const INITIAL: HeadroomSetting = {
  cable: DEFAULT_CONFIG.cableMetres,
  headroom: DEFAULT_CONFIG.headroomFrames,
};

const challenge = (setting: HeadroomSetting, id: string) => {
  const found = losslessDcChallenges(setting).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2632: the lossless-DC challenges are reached by the settings the simulation says reach them', () => {
  it('none is reached at 96 m with 10 frames of headroom', () => {
    expect(losslessDcChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('smallest-headroom: 13 frames at 192 m drops nothing, 12 drops 11 frames, 14 is not the smallest', () => {
    const reached = challenge({ cable: 192, headroom: 13 }, 'smallest-headroom');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('with 12 frames, 11 are dropped');
    expect(reached.why.en).toContain('estimate asks for 18');
    expect(reached.why.ja).toContain('11 フレームが捨てられます');
    // Why the switch needs less than the one-port estimate.
    expect(reached.why.ja).toContain('共有バッファ');
    expect(reached.why.en).toContain('one shared buffer');
    expect(challenge({ cable: 192, headroom: 12 }, 'smallest-headroom').reached).toBe(false);
    expect(challenge({ cable: 192, headroom: 14 }, 'smallest-headroom').reached).toBe(false);
  });

  it('kindest-to-v: 7 frames at 96 m gives V 188 turns with no drop; 6 drops, 8 gives V fewer', () => {
    const reached = challenge({ cable: 96, headroom: 7 }, 'kindest-to-v');
    expect(reached.reached).toBe(true);
    expect(simulate('pfc', { ...DEFAULT_CONFIG, headroomFrames: 7 }).innocentSent).toBe(188);
    expect(reached.why.en).toContain('V got 188 of its 350 turns');
    expect(reached.why.en).toContain('XOFF at 104 of 160');
    expect(challenge({ cable: 96, headroom: 6 }, 'kindest-to-v').reached).toBe(false);
    expect(challenge({ cable: 96, headroom: 8 }, 'kindest-to-v').reached).toBe(false);
    expect(challenge({ cable: 72, headroom: 7 }, 'kindest-to-v').reached).toBe(false);
  });

  it('longest-cable: 144 m is the longest the 10 frames protect; 168 m drops 28; 120 m is not the longest', () => {
    const reached = challenge({ cable: 144, headroom: 10 }, 'longest-cable');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('At 168 m, 28 frames are dropped');
    expect(challenge({ cable: 168, headroom: 10 }, 'longest-cable').reached).toBe(false);
    expect(challenge({ cable: 120, headroom: 10 }, 'longest-cable').reached).toBe(false);
    expect(challenge({ cable: 144, headroom: 11 }, 'longest-cable').reached).toBe(false);
  });
});

describe('TC-2721: the three lossless-DC challenges ask for estimates valued by the PFC simulation', () => {
  const byId = (id: string) => challenge(INITIAL, id).estimate!;

  it('smallest-headroom: 13 frames, the setting that reaches it; the one-port 18 is named in the gap', () => {
    expect(byId('smallest-headroom')).toMatchObject({ unit: { en: 'frames' }, value: 13 });
    expect(
      challenge({ cable: 192, headroom: byId('smallest-headroom').value }, 'smallest-headroom')
        .reached,
    ).toBe(true);
    expect(byId('smallest-headroom').gap.en).toContain('18');
    expect(byId('smallest-headroom').gap.ja).toContain('共有バッファ');
  });

  it('kindest-to-v: 7 frames, the setting that reaches it', () => {
    expect(byId('kindest-to-v')).toMatchObject({ unit: { en: 'frames' }, value: 7 });
    expect(
      challenge({ cable: 96, headroom: byId('kindest-to-v').value }, 'kindest-to-v').reached,
    ).toBe(true);
    expect(byId('kindest-to-v').gap.en).toContain('XOFF');
  });

  it('longest-cable: 144 m, the setting that reaches it; the one-port 96 m is named in the gap', () => {
    expect(byId('longest-cable')).toMatchObject({ unit: { en: 'm' }, value: 144 });
    expect(
      challenge({ cable: byId('longest-cable').value, headroom: 10 }, 'longest-cable').reached,
    ).toBe(true);
    expect(byId('longest-cable').gap.en).toContain('96 m');
  });
});

describe('TC-2817: each lossless-DC estimate asks for its number and explains a miss in each direction', () => {
  const byId = (id: string) => challenge(INITIAL, id).estimate!;
  it('smallest-headroom: high names the one-port 18, low the drops with 11 frames at 192 m', () => {
    expect(byId('smallest-headroom').question?.ja).toBe(
      'まず予想：192 m のケーブルで、フレームを 1 つも失わない最小のポートごとのヘッドルームは何フレーム？',
    );
    expect(byId('smallest-headroom').gapHigh?.en).toContain('18');
    expect(byId('smallest-headroom').gapLow?.en).toContain('11 frames per port, 34 frames');
    expect(byId('smallest-headroom').gapLow?.ja).toContain('34 フレーム');
  });
  it('kindest-to-v: the brief’s question; low misses drop frames', () => {
    expect(byId('kindest-to-v').question?.ja).toBe(
      'まず予想：ポートごとのヘッドルームは何フレーム？',
    );
    expect(byId('kindest-to-v').question?.en).toBe(
      'First, estimate: how many frames of headroom per port?',
    );
    expect(byId('kindest-to-v').gapHigh?.en).toContain('XOFF');
    expect(byId('kindest-to-v').gapLow?.en).toContain('5 frames per port, 50 frames');
  });
  it('longest-cable: low names the one-port 96 m, high the drops at 168 m and 192 m', () => {
    expect(byId('longest-cable').question?.ja).toBe(
      'まず予想：ヘッドルーム 10 フレームのまま、フレームを 1 つも失わない最長のケーブルは何 m？',
    );
    expect(byId('longest-cable').gapLow?.en).toContain('96 m');
    expect(byId('longest-cable').gapHigh?.en).toContain('168 m, 28 frames');
    expect(byId('longest-cable').gapHigh?.en).toContain('192 m, 63');
  });
});
