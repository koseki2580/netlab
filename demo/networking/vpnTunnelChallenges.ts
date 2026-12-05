/**
 * The site-to-site VPN lesson's challenges (REQ-449, REQ-450): goals reached
 * with the lesson's own controls (the destination, the inner packet size and
 * the path MTU). Every `reached` and every number in `why` comes from
 * vpnTunnel.ts.
 *
 * Standards: IPsec picks the SA by the traffic selectors of its SPD; traffic
 * no entry matches is BYPASSed by most gateways, though RFC 4301 §4.4.1 says a
 * complete SPD should DISCARD it. WireGuard sends a packet only to the peer
 * whose AllowedIPs contain its destination and drops it when none does
 * (cryptokey routing, WireGuard paper §2). ESP appends padding, a 2-byte
 * trailer and the ICV after the data, the padding aligning the trailer to
 * 4 bytes (RFC 4303 §2.4–2.8); AES-GCM uses an 8-byte IV and a 16-byte ICV
 * (RFC 4106 §3, §6). PPPoE leaves a 1492-byte MTU (RFC 2516 §7).
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  DESTINATIONS,
  ESP_HEADER,
  ESP_ICV,
  ESP_IV,
  ESP_TRAILER,
  INNER_SRC,
  IPSEC_POLICIES,
  IPV4_HEADER,
  WG_PEERS,
  WG_ROUTE,
  ipsecDecision,
  maxInner,
  wireguardDecision,
  wrap,
} from './vpnTunnel';

/** The inner-packet slider, bytes. */
export const INNER_RANGE = { min: 40, max: 1500 } as const;
/** The path MTUs the lesson offers. */
export const PATH_MTUS = [1500, 1492] as const;
export type PathMtu = (typeof PATH_MTUS)[number];
/** The PPPoE path the second challenge uses. */
const PPPOE_MTU: PathMtu = 1492;

export interface VpnSettings {
  readonly dest: (typeof DESTINATIONS)[number];
  readonly inner: number;
  readonly pathMtu: PathMtu;
}

export const START_SETTINGS: VpnSettings = { dest: DESTINATIONS[0], inner: 1500, pathMtu: 1500 };

/** The largest inner packet IPsec carries over the 1492-byte path: 1438 B. */
export const IPSEC_PPPOE_MAX = maxInner('ipsec', PPPOE_MTU);

/** Everything ESP adds, in front of the data and after it. */
const ESP_FRONT = IPV4_HEADER + ESP_HEADER + ESP_IV;
const ESP_BACK = ESP_TRAILER + ESP_ICV;

export function vpnTunnelChallenges(settings: VpnSettings): Challenge[] {
  const ipsec = ipsecDecision(INNER_SRC, settings.dest);
  const wg = wireguardDecision(settings.dest);
  const wrapped = wrap('ipsec', settings.inner, settings.pathMtu);
  const oneMore = wrap('ipsec', settings.inner + 1, settings.pathMtu);

  // 1. IPsec fails open, WireGuard fails closed, for the same destination.
  const failOpenClosed = ipsec.action === 'bypass' && wg.action === 'no-peer';

  // 2. On the PPPoE path, the largest inner packet IPsec still carries whole.
  const largestOverPppoe = settings.pathMtu === PPPOE_MTU && wrapped.fits && !oneMore.fits;

  const remotes = IPSEC_POLICIES.map((p) => p.remote).join(', ');
  const allowed = WG_PEERS.map((p) => `${p.allowedIps} (${p.peer})`).join(', ');
  const allowedJa = WG_PEERS.map((p) => `${p.allowedIps}（${p.peer}）`).join('、');

  return [
    {
      id: 'fail-open',
      goal: {
        en: 'Pick a destination that IPsec sends out unencrypted while WireGuard sends nothing at all.',
        ja: 'IPsec なら暗号化せずに送り出し、WireGuard なら何も送らない宛先を選んでください。',
      },
      hint: {
        en: 'Each method makes two checks. Which destination passes WireGuard’s route but matches nothing after it, and what does IPsec do with traffic no selector matches?',
        ja: 'どちらの方式も 2 段階で判断します。WireGuard の経路には入るのに、その先のどれにも当てはまらない宛先はどれでしょう。そして、どのセレクタにも当てはまらない通信を IPsec はどう扱いますか。',
      },
      reached: failOpenClosed,
      why: {
        en: `${settings.dest} is in none of the IPsec selectors’ remote ranges (${remotes}), so the gateway bypasses IPsec and routes it in the clear. WireGuard’s route ${WG_ROUTE} does contain it, so it enters wg0, but no peer’s AllowedIPs (${allowed}) contain it, so wg0 drops it.`,
        ja: `${settings.dest} は IPsec のセレクタの宛先範囲（${remotes}）のどれにも入らないので、ゲートウェイは IPsec を通さず、暗号化せずにルーティングします。WireGuard の経路 ${WG_ROUTE} には含まれるので wg0 に入りますが、どのピアの AllowedIPs（${allowedJa}）にも含まれないので、wg0 が破棄します。`,
      },
    },
    {
      id: 'ipsec-pppoe-max',
      goal: {
        en: `On the ${PPPOE_MTU}-byte PPPoE path, find the largest inner packet IPsec carries without fragmenting.`,
        ja: `${PPPOE_MTU} バイトの PPPoE の経路で、IPsec がフラグメント化せずに運べる最も大きい内側のパケットを見つけてください。`,
      },
      hint: {
        en: 'ESP adds bytes in front of the inner packet and after it. Count both, then take them from the path MTU.',
        ja: 'ESP は内側のパケットの前にも後ろにもバイトを足します。両方を数えて、経路 MTU から引いてみてください。',
      },
      reached: largestOverPppoe,
      why: {
        en: `${settings.inner} + ${wrapped.overhead} bytes of IPsec (${ESP_FRONT} in front: outer IPv4, ESP header and IV; ${ESP_BACK + wrapped.padding} after: ${wrapped.padding} padding, the trailer and the ICV) = ${wrapped.outer}, within ${settings.pathMtu}. At ${settings.inner + 1} bytes the packet would be ${oneMore.outer}.`,
        ja: `${settings.inner} に IPsec の ${wrapped.overhead} バイト（前に ${ESP_FRONT}：外側 IPv4、ESP ヘッダー、IV。後ろに ${ESP_BACK + wrapped.padding}：パディング ${wrapped.padding}、トレーラ、ICV）を足すと ${wrapped.outer} で、${settings.pathMtu} に収まります。${settings.inner + 1} バイトなら ${oneMore.outer} バイトになります。`,
      },
      // Tolerance 3: a first-principles estimate that skips ESP's 4-byte
      // alignment of the trailer (RFC 4303 §2.4) can be off by up to 3 bytes;
      // forgetting the trailer and ICV after the data is 18 bytes off.
      estimate: {
        unit: { en: 'bytes', ja: 'バイト' },
        value: IPSEC_PPPOE_MAX,
        tolerance: 3,
        question: {
          en: `First, estimate: over the ${PPPOE_MTU}-byte path, what is the largest inner packet, in bytes, IPsec carries whole?`,
          ja: `まず予想：${PPPOE_MTU} バイトの経路で、IPsec が分割せずに運べる内側のパケットは最大何バイト？`,
        },
        gapLow: {
          en: `Smaller than needed: ${IPSEC_PPPOE_MAX} + ${wrap('ipsec', IPSEC_PPPOE_MAX, PPPOE_MTU).overhead} bytes of IPsec is exactly ${wrap('ipsec', IPSEC_PPPOE_MAX, PPPOE_MTU).outer}, so it still fits. ESP over AES-GCM adds ${ESP_FRONT + ESP_BACK} bytes plus padding, nothing more.`,
          ja: `必要より小さい値です。${IPSEC_PPPOE_MAX} に IPsec の ${wrap('ipsec', IPSEC_PPPOE_MAX, PPPOE_MTU).overhead} バイトを足すとちょうど ${wrap('ipsec', IPSEC_PPPOE_MAX, PPPOE_MTU).outer} で、まだ収まります。AES-GCM の ESP が足すのは ${ESP_FRONT + ESP_BACK} バイトとパディングだけです。`,
        },
        gap: {
          en: `ESP adds ${ESP_FRONT} bytes in front (outer IPv4 ${IPV4_HEADER}, ESP header ${ESP_HEADER}, IV ${ESP_IV}) and ${ESP_BACK} after the data (trailer ${ESP_TRAILER}, ICV ${ESP_ICV}), and the path is ${PPPOE_MTU}, not 1500: ${PPPOE_MTU} − ${ESP_FRONT + ESP_BACK} = ${PPPOE_MTU - ESP_FRONT - ESP_BACK}, and padding to a multiple of 4 leaves ${IPSEC_PPPOE_MAX}. Counting only the headers in front gives ${PPPOE_MTU - ESP_FRONT}.`,
          ja: `ESP は前に ${ESP_FRONT} バイト（外側 IPv4 ${IPV4_HEADER}、ESP ヘッダー ${ESP_HEADER}、IV ${ESP_IV}）、データの後ろに ${ESP_BACK} バイト（トレーラ ${ESP_TRAILER}、ICV ${ESP_ICV}）を足します。経路は 1500 ではなく ${PPPOE_MTU} なので、${PPPOE_MTU} − ${ESP_FRONT + ESP_BACK} = ${PPPOE_MTU - ESP_FRONT - ESP_BACK}、4 の倍数へのパディングを考えると ${IPSEC_PPPOE_MAX} です。前のヘッダーだけを数えると ${PPPOE_MTU - ESP_FRONT} になってしまいます。`,
        },
      },
    },
  ];
}
