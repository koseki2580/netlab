/** REQ-449 — the 5G mobile-core lesson's challenges (TC-2652). */
import { describe, expect, it } from 'vitest';
import { innerSizes } from './mobileCore';
import { mobileCoreChallenges, type MobileCoreChallengeState } from './mobileCoreChallenges';

/** The lesson's state when the challenges first appear. */
const INITIAL: MobileCoreChallengeState = { outer: 'ipv4', container: true, transportMtu: 1500 };

const challenge = (state: Partial<MobileCoreChallengeState>, id: string) =>
  mobileCoreChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

describe('TC-2652: the mobile-core challenges are reached only by settings the model confirms', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(mobileCoreChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false]);
  });

  it('ue-keeps-1500: IPv4 at 1544 with the container; 1540, 1548, IPv6 at 1564 or no container are not', () => {
    expect(challenge({ transportMtu: 1544 }, 'ue-keeps-1500').reached).toBe(true);
    expect(challenge({ transportMtu: 1540 }, 'ue-keeps-1500').reached).toBe(false);
    expect(challenge({ transportMtu: 1548 }, 'ue-keeps-1500').reached).toBe(false);
    expect(challenge({ outer: 'ipv6', transportMtu: 1564 }, 'ue-keeps-1500').reached).toBe(false);
    expect(challenge({ container: false, transportMtu: 1536 }, 'ue-keeps-1500').reached).toBe(
      false,
    );
    const why = challenge({ transportMtu: 1544 }, 'ue-keeps-1500').why;
    expect(why.en).toContain(`1544 − ${innerSizes(1544, 'ipv4', true).overhead.total}`);
    expect(why.ja).toContain('1564');
  });

  it('ipv6-same-mtu: IPv6 at 1520 gives 1456 again; 1516, or IPv4 at 1520, is not', () => {
    expect(challenge({ outer: 'ipv6', transportMtu: 1520 }, 'ipv6-same-mtu').reached).toBe(true);
    expect(challenge({ outer: 'ipv6', transportMtu: 1516 }, 'ipv6-same-mtu').reached).toBe(false);
    expect(challenge({ transportMtu: 1500 }, 'ipv6-same-mtu').reached).toBe(false);
    const why = challenge({ outer: 'ipv6', transportMtu: 1520 }, 'ipv6-same-mtu').why;
    expect(why.en).toContain(`1520 − 64 = ${innerSizes(1520, 'ipv6', true).innerMtu}`);
    expect(why.ja).toContain(`MSS もまた ${innerSizes(1520, 'ipv6', true).tcpMss}`);
  });
});

describe('TC-2744: the smallest-transport-MTU challenge asks for an estimate in bytes, the model’s 1544', () => {
  it('ue-keeps-1500’s estimate is the MTU that reaches it; the gap names the GTP-U extension bytes', () => {
    const estimate = challenge({}, 'ue-keeps-1500').estimate;
    expect(estimate?.value).toBe(1544);
    expect(estimate?.tolerance).toBe(0);
    expect(challenge({ transportMtu: estimate!.value }, 'ue-keeps-1500').reached).toBe(true);
    expect(estimate?.gap.en).toContain('1536');
    expect(estimate?.gap.en).toContain('44 bytes');
    expect(estimate?.gap.ja).toContain('PDU Session Container');
    expect(challenge({}, 'ipv6-same-mtu').estimate).toBeUndefined();
  });
});

describe('TC-2828: the transport-MTU estimate says it asks for bytes in the slider’s range; too small and too large are explained by their own cause', () => {
  const est = challenge({}, 'ue-keeps-1500').estimate!;
  it('the question names the smallest transport MTU, IPv4 with the container, and 1400–1600 bytes', () => {
    expect(est.question?.ja).toBe(
      'まず予想：トランスポートが IPv4 でコンテナ付きのとき、UE の 1500 バイトのパケットを運べる最小のトランスポート MTU は何バイト？（スライダーは 1400〜1600 バイト、4 バイト刻み）',
    );
    expect(est.question?.en).toContain('smallest transport MTU, in bytes');
  });
  it('too small misses the GTP-U extension (1536); too large uses IPv6 (1564) or counts the UE’s own header twice', () => {
    expect(est.gapLow?.en).toContain('suggests 1536');
    expect(est.gapLow?.ja).toContain('オプション欄');
    expect(est.gapHigh?.en).toContain('that would need 1564');
    expect(est.gapHigh?.en).toContain('already include its own IP header');
    expect(est.gapHigh?.ja).toContain('1544 です');
  });
});
