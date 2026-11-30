/** REQ-449 — the TCP options lesson's challenges, checked by the tcpOptions model (TC-2686). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOST, FAR_RTT_MS } from './tcpOptions';
import { tcpOptionsChallenges, type TcpOptionsState } from './tcpOptionsChallenges';

const INITIAL: TcpOptionsState = { rttMs: FAR_RTT_MS, stripped: false, lost: DEFAULT_LOST };

const challenge = (state: TcpOptionsState, id: string) => {
  const found = tcpOptionsChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2686: the TCP options challenges are reached by the settings the model says reach them', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(tcpOptionsChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('stripped-longest: stripped at 50 ms gives 10.5 Mbit/s; 55 ms falls to 9.5; 45 ms is not the longest', () => {
    const state: TcpOptionsState = { ...INITIAL, stripped: true, rttMs: 50 };
    const reached = challenge(state, 'stripped-longest');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.5 Mbit/s');
    expect(reached.why.en).toContain('9.5 Mbit/s');
    expect(reached.why.ja).toContain('10.5 Mbit/s');
    expect(challenge({ ...state, rttMs: 55 }, 'stripped-longest').reached).toBe(false);
    expect(challenge({ ...state, rttMs: 45 }, 'stripped-longest').reached).toBe(false);
    // Not stripped: scaling fills the link, the goal is about the stripped path.
    expect(challenge({ ...state, stripped: false }, 'stripped-longest').reached).toBe(false);
  });

  it('shift-ten: 270 ms needs 33.75 MB, over shift 9; 265 ms fits shift 9; 275 ms is not the shortest', () => {
    const state: TcpOptionsState = { ...INITIAL, rttMs: 270 };
    const reached = challenge(state, 'shift-ten');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('33.75 MB');
    expect(reached.why.en).toContain('33,553,920 bytes');
    expect(reached.why.en).toContain('shift 9 is enough');
    expect(reached.why.ja).toContain('33.75 MB');
    expect(challenge({ ...state, rttMs: 265 }, 'shift-ten').reached).toBe(false);
    expect(challenge({ ...state, rttMs: 275 }, 'shift-ten').reached).toBe(false);
    expect(challenge({ ...state, stripped: true }, 'shift-ten').reached).toBe(false);
  });

  it('too-many-blocks: five separate losses need five blocks; adjacent losses or a sixth loss do not count', () => {
    const state: TcpOptionsState = { ...INITIAL, lost: [5, 9, 14, 3, 11] };
    const reached = challenge(state, 'too-many-blocks');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('holds 5 separate blocks');
    expect(reached.why.en).toContain('34 bytes');
    expect(reached.why.en).toContain('ACK says 3');
    expect(reached.why.ja).toContain('5 個');
    // Five losses, two of them next to each other: only four blocks.
    expect(challenge({ ...state, lost: [5, 6, 9, 14, 16] }, 'too-many-blocks').reached).toBe(false);
    // Six separate losses: too many blocks, but not the fewest losses.
    expect(challenge({ ...state, lost: [1, 3, 5, 9, 11, 14] }, 'too-many-blocks').reached).toBe(
      false,
    );
  });
});

describe('TC-2755: the TCP options find-the-value challenges ask for an estimate whose value is the model’s reaching value', () => {
  const estimateOf = (id: string) => challenge(INITIAL, id).estimate;

  it('stripped-longest asks for 50 ms, the round trip that reaches it, and names the 65,535-byte cap', () => {
    const estimate = estimateOf('stripped-longest');
    expect(estimate?.value).toBe(50);
    expect(estimate?.unit.en).toBe('ms');
    expect(
      challenge({ ...INITIAL, stripped: true, rttMs: estimate!.value }, 'stripped-longest').reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('65,535');
    expect(estimate?.gap.ja).toContain('65,535');
  });

  it('shift-ten asks for 270 ms, the round trip that reaches it, and names shift 9’s window', () => {
    const estimate = estimateOf('shift-ten');
    expect(estimate?.value).toBe(270);
    expect(challenge({ ...INITIAL, rttMs: estimate!.value }, 'shift-ten').reached).toBe(true);
    expect(estimate?.gap.en).toContain('33,553,920');
    expect(estimate?.gap.ja).toContain('33,553,920');
  });

  it('too-many-blocks asks for 5 losses, as many as the reaching losses, and names the 2-byte SACK header', () => {
    const estimate = estimateOf('too-many-blocks');
    const lost = [5, 9, 14, 3, 11];
    expect(estimate?.value).toBe(5);
    expect(lost).toHaveLength(estimate!.value);
    expect(challenge({ ...INITIAL, lost }, 'too-many-blocks').reached).toBe(true);
    expect(estimate?.gap.en).toContain('2 + 8 × 4 = 34');
    expect(estimate?.gap.ja).toContain('2 + 8 × 4 = 34');
  });
});

describe('TC-2837: each TCP options estimate names the number it wants; a low miss and a high miss get their own causes', () => {
  it('stripped-longest asks for a round trip in ms; low names bytes vs bits, high the window stuck at 65,535 bytes', () => {
    const est = challenge(INITIAL, 'stripped-longest').estimate!;
    expect(est.question?.ja).toBe(
      'まず予想：ウィンドウスケールが消されたとき、ダウンロードが 10 Mbit/s に届く最長の往復時間は何 ms？',
    );
    expect(est.gapLow?.en).toContain('65,535 bytes are 524,280 bits');
    expect(est.gapHigh?.en).toContain('cannot grow past 65,535 bytes');
    expect(est.gapHigh?.en).toContain('At 55 ms');
  });

  it('shift-ten asks for a round trip in ms; low says shift 9 still fits below 268.4 ms, high names shift 10’s own 536.9 ms', () => {
    const est = challenge(INITIAL, 'shift-ten').estimate!;
    expect(est.question?.ja).toContain('シフト 10 が必要になる最短の往復時間は何 ms？');
    expect(est.gapLow?.en).toContain('Below 268.4 ms, shift 9 is still enough');
    expect(est.gapHigh?.en).toContain('536.9 ms');
  });

  it('too-many-blocks asks for lost segments; low says 4 blocks still fit, high names the 40 ÷ 8 slip', () => {
    const est = challenge(INITIAL, 'too-many-blocks').estimate!;
    expect(est.question?.ja).toContain('いちばん少ない損失は何セグメント？');
    expect(est.gapLow?.en).toContain('So 4 losses, making 4 blocks, can still all be listed');
    expect(est.gapHigh?.en).toContain('40 ÷ 8 = 5 blocks do not fit');
  });
});
