import type { Challenge } from '../components/LessonChallenges';
import { innerSizes, type OuterFamily } from './mobileCore';

/** REQ-449 — the 5G mobile-core lesson's challenges, checked by its model. */

export interface MobileCoreChallengeState {
  readonly outer: OuterFamily;
  /** Whether the PDU Session Container is carried. */
  readonly container: boolean;
  readonly transportMtu: number;
}

const UE_MTU = 1500;
/** The slider's step: the transport MTU moves 4 bytes at a time. */
const STEP = 4;
/** The transport MTU slider's range. */
const MTU_MIN = 1400;
const MTU_MAX = 1600;
/** The smallest transport MTU on the slider that the model says carries a full UE packet over IPv4 with the container. */
const SMALLEST_MTU = Array.from(
  { length: (MTU_MAX - MTU_MIN) / STEP + 1 },
  (_, i) => MTU_MIN + i * STEP,
).find((mtu) => innerSizes(mtu, 'ipv4', true).innerMtu >= UE_MTU)!;

export function mobileCoreChallenges(state: MobileCoreChallengeState): Challenge[] {
  const { outer, container, transportMtu } = state;
  const now = innerSizes(transportMtu, outer, container);
  const below = innerSizes(transportMtu - STEP, outer, container);
  const v4 = innerSizes(transportMtu, 'ipv4', true);
  // The inner MTU the lesson starts from: a 1500-byte IPv4 transport with the container.
  const lessonMtu = innerSizes(1500, 'ipv4', true).innerMtu;
  const v4Overhead = innerSizes(0, 'ipv4', true).overhead.total;
  const family = outer === 'ipv4' ? 'IPv4' : 'IPv6';
  const o = innerSizes(0, 'ipv4', true).overhead;
  const basic = o.outerIp + o.udp + o.gtpMandatory;

  return [
    {
      id: 'ue-keeps-1500',
      goal: {
        en: `Keep the PDU Session Container on, and find the smallest transport MTU on which the UE can still send ${UE_MTU}-byte packets.`,
        ja: `PDU Session Container は付けたまま、UE が ${UE_MTU} バイトのパケットを送れる、いちばん小さいトランスポートの MTU を見つけてください。`,
      },
      hint: {
        en: 'The transport must carry the UE’s packet plus every tunnel header. Which outer IP costs less?',
        ja: 'トランスポートは、UE のパケットにトンネルのヘッダを全部足した大きさを運ぶ必要があります。外側の IP はどちらが小さいでしょう。',
      },
      reached: container && outer === 'ipv4' && now.innerMtu >= UE_MTU && below.innerMtu < UE_MTU,
      why: {
        en: `${transportMtu} − ${now.overhead.total} bytes of tunnel (${family} ${now.overhead.outerIp}, UDP ${now.overhead.udp}, GTP-U ${now.overhead.gtpMandatory + now.overhead.gtpOptional}, container ${now.overhead.pduSessionContainer}) = ${now.innerMtu}. With an outer IPv6 header, 20 bytes larger, it would take ${UE_MTU + innerSizes(0, 'ipv6', true).overhead.total}.`,
        ja: `${transportMtu} からトンネルの ${now.overhead.total} バイト（${family} ${now.overhead.outerIp}、UDP ${now.overhead.udp}、GTP-U ${now.overhead.gtpMandatory + now.overhead.gtpOptional}、コンテナ ${now.overhead.pduSessionContainer}）を引くと ${now.innerMtu} です。外側を 20 バイト大きい IPv6 にすると、${UE_MTU + innerSizes(0, 'ipv6', true).overhead.total} が必要になります。`,
      },
      estimate: {
        unit: { en: 'bytes', ja: 'バイト' },
        value: SMALLEST_MTU,
        // Zero: every header has a fixed size, so the sum is exact; the slider moves 4 bytes,
        // and one step off is a whole 4-byte field left out.
        tolerance: 0,
        question: {
          en: `First, estimate: with an IPv4 transport and the container on, what is the smallest transport MTU, in bytes, that still carries the UE’s ${UE_MTU}-byte packets? (The slider runs from ${MTU_MIN} to ${MTU_MAX} bytes in ${STEP}-byte steps.)`,
          ja: `まず予想：トランスポートが IPv4 でコンテナ付きのとき、UE の ${UE_MTU} バイトのパケットを運べる最小のトランスポート MTU は何バイト？（スライダーは ${MTU_MIN}〜${MTU_MAX} バイト、${STEP} バイト刻み）`,
        },
        gapLow: {
          en: `Too small: a header-by-header sum misses the extension. IPv4 ${o.outerIp} + UDP ${o.udp} + the GTP-U header ${o.gtpMandatory} = ${basic} suggests ${UE_MTU + basic}, but carrying the PDU Session Container also turns on GTP-U’s ${o.gtpOptional}-byte optional field and adds the ${o.pduSessionContainer}-byte container itself: ${o.total} bytes of tunnel, so ${SMALLEST_MTU}.`,
          ja: `小さすぎます。ヘッダを順に足すと拡張ヘッダの分が抜けやすくなります。IPv4 ${o.outerIp} + UDP ${o.udp} + GTP-U ヘッダ ${o.gtpMandatory} = ${basic} なら ${UE_MTU + basic} ですが、PDU Session Container を運ぶと GTP-U の ${o.gtpOptional} バイトのオプション欄が付き、コンテナ自体の ${o.pduSessionContainer} バイトも加わります。トンネルは合計 ${o.total} バイトなので ${SMALLEST_MTU} です。`,
        },
        gapHigh: {
          en: `Too large: the outer header here is IPv4, ${o.outerIp} bytes, not IPv6’s ${innerSizes(0, 'ipv6', true).overhead.outerIp} (that would need ${UE_MTU + innerSizes(0, 'ipv6', true).overhead.total}), and the UE’s ${UE_MTU} bytes already include its own IP header, so nothing more is added for it. The tunnel is ${o.total} bytes: IPv4 ${o.outerIp}, UDP ${o.udp}, GTP-U ${o.gtpMandatory + o.gtpOptional}, container ${o.pduSessionContainer}, so ${SMALLEST_MTU}.`,
          ja: `大きすぎます。ここでの外側のヘッダは IPv4 の ${o.outerIp} バイトで、IPv6 の ${innerSizes(0, 'ipv6', true).overhead.outerIp} バイトではありません（IPv6 なら ${UE_MTU + innerSizes(0, 'ipv6', true).overhead.total} が必要）。また UE の ${UE_MTU} バイトには UE 自身の IP ヘッダがもう含まれているので、その分は足しません。トンネルは IPv4 ${o.outerIp}、UDP ${o.udp}、GTP-U ${o.gtpMandatory + o.gtpOptional}、コンテナ ${o.pduSessionContainer} の合計 ${o.total} バイトなので ${SMALLEST_MTU} です。`,
        },
        gap: {
          en: `The term a header-by-header sum misses is the extension: IPv4 ${o.outerIp} + UDP ${o.udp} + the GTP-U header ${o.gtpMandatory} = ${basic} suggests ${UE_MTU + basic}. Carrying the PDU Session Container also turns on GTP-U’s ${o.gtpOptional}-byte optional field (sequence number, N-PDU number, next extension type) and adds the ${o.pduSessionContainer}-byte container itself: ${o.total} bytes, so ${SMALLEST_MTU}.`,
          ja: `ヘッダを順に足すと抜けやすいのは拡張ヘッダの分です。IPv4 ${o.outerIp} + UDP ${o.udp} + GTP-U ヘッダ ${o.gtpMandatory} = ${basic} なら ${UE_MTU + basic} になりそうですが、PDU Session Container を運ぶと GTP-U の ${o.gtpOptional} バイトのオプション欄（シーケンス番号、N-PDU 番号、次の拡張ヘッダの種類）が付き、さらにコンテナ自体の ${o.pduSessionContainer} バイトが加わります。合計 ${o.total} バイトなので ${SMALLEST_MTU} です。`,
        },
      },
    },
    {
      id: 'ipv6-same-mtu',
      goal: {
        en: `Move the transport to IPv6 with the container on, and give the UE the same inner MTU as before, ${lessonMtu}, by changing the transport MTU.`,
        ja: `トランスポートを IPv6 にし、コンテナを付けたまま、トランスポートの MTU を変えて UE の内側の MTU を元の ${lessonMtu} にしてください。`,
      },
      hint: {
        en: 'Only the outer header changed. How much larger is an IPv6 header than an IPv4 one?',
        ja: '変わったのは外側のヘッダだけです。IPv6 のヘッダは IPv4 より何バイト大きいでしょう。',
      },
      reached: container && outer === 'ipv6' && now.innerMtu === lessonMtu,
      why: {
        en: `The outer IPv6 header is ${now.overhead.outerIp} bytes instead of ${v4.overhead.outerIp}, so the tunnel costs ${now.overhead.total} instead of ${v4Overhead}: ${transportMtu} − ${now.overhead.total} = ${now.innerMtu}, and the TCP MSS is again ${now.tcpMss}. The transport has to grow by exactly the extra ${now.overhead.total - v4Overhead} bytes.`,
        ja: `外側の IPv6 ヘッダは ${v4.overhead.outerIp} バイトではなく ${now.overhead.outerIp} バイトなので、トンネルは ${v4Overhead} ではなく ${now.overhead.total} バイトかかります。${transportMtu} − ${now.overhead.total} = ${now.innerMtu} で、TCP の MSS もまた ${now.tcpMss} です。トランスポートは、増えた ${now.overhead.total - v4Overhead} バイトちょうどだけ大きくする必要があります。`,
      },
    },
  ];
}
