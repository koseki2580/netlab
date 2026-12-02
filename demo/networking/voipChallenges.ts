/**
 * The VoIP lesson's challenges (REQ-449, estimates REQ-450): goals reached with
 * the lesson's callee, voice-per-packet and jitter-buffer controls. Every
 * `reached` and every number in `why` comes from the model in voip.ts.
 * - An answer must keep at least one offered codec (RFC 3264 §6); a callee that
 *   supports none rejects the INVITE with 488 Not Acceptable Here
 *   (RFC 3261 §21.4.26).
 * - Every RTP packet pays IPv4 20 + UDP 8 + RTP 12 bytes (RFC 791, RFC 768,
 *   RFC 3550 §5.1), so fewer, longer packets cost fewer header bits.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  BASE_DELAY_MS,
  CALLEES,
  CODECS,
  ETHERNET_BYTES,
  HEADER_BYTES,
  JITTER_MS,
  OFFERED,
  PACKET_TIMES_MS,
  bandwidth,
  callSetup,
  jitterBuffer,
  type CalleeId,
  type Codec,
} from './voip';

/** The buffer slider, ms. */
export const BUFFER_RANGE_MS = { min: 0, max: 100 } as const;
/** The Ethernet budget the second challenge sets for one G.711 call direction, kbit/s. */
const ETHERNET_BUDGET_KBPS = 80;

/** How the lesson names each codec. */
export const CODEC_NAMES: Readonly<Record<Codec, string>> = {
  opus: 'Opus',
  pcmu: 'G.711 µ-law',
  g722: 'G.722',
};

export interface VoipControls {
  readonly callee: CalleeId;
  readonly packetMs: number;
  readonly bufferMs: number;
}

const lossFree = (bufferMs: number) => jitterBuffer(bufferMs).late.length === 0;
const smallestLossFree = (bufferMs: number) =>
  lossFree(bufferMs) && (bufferMs === BUFFER_RANGE_MS.min || !lossFree(bufferMs - 1));

/** The buffer that reaches the third challenge, by the model: 52 ms. */
export const LOSS_FREE_BUFFER_MS = (() => {
  for (let ms = BUFFER_RANGE_MS.min; ms <= BUFFER_RANGE_MS.max; ms++) {
    if (smallestLossFree(ms)) return ms;
  }
  throw new Error('no buffer on the slider loses nothing');
})();

const worstJitter = Math.max(...JITTER_MS);

export function voipChallenges(controls: VoipControls): Challenge[] {
  const { callee, packetMs, bufferMs } = controls;
  const setup = callSetup(callee);
  const supported = CALLEES[callee].map((c) => CODEC_NAMES[c]).join(' + ');
  const offered = OFFERED.map((c) => CODEC_NAMES[c]).join(', ');

  const g711 = bandwidth('pcmu', packetMs);
  const g711Others = PACKET_TIMES_MS.filter((ms) => ms !== packetMs).map((ms) => ({
    ms,
    kbps: bandwidth('pcmu', ms).ethernetKbps,
  }));

  const playout = jitterBuffer(bufferMs);
  const oneLess = bufferMs > BUFFER_RANGE_MS.min ? jitterBuffer(bufferMs - 1) : null;
  const worstIndex = JITTER_MS.indexOf(worstJitter);

  return [
    {
      id: 'refused-488',
      goal: {
        en: 'Make the callee refuse the call.',
        ja: '着信側に呼を拒否させてください。',
      },
      hint: {
        en: 'The answer may only pick from the codecs the caller offered. What if it can pick none?',
        ja: 'アンサーは、発信側がオファーしたコーデックの中からしか選べません。1 つも選べなかったら？',
      },
      reached: setup.status === 488,
      why: {
        en: `The offer lists ${offered}; the callee supports only ${supported}. With no codec in common there is nothing to answer, so it replies 488 Not Acceptable Here instead of 200 OK, and no RTP flows.`,
        ja: `オファーは ${offered}、着信側が対応しているのは ${supported} だけです。共通のコーデックがないのでアンサーを作れず、200 OK ではなく 488 Not Acceptable Here を返します。RTP は流れません。`,
      },
    },
    {
      id: 'ethernet-budget',
      goal: {
        en: `Fit one direction of a G.711 call under ${ETHERNET_BUDGET_KBPS} kbit/s on Ethernet. The codec itself stays at ${CODECS.pcmu.bitrateBps / 1000} kbit/s.`,
        ja: `G.711 の通話の片方向を、Ethernet 込みで ${ETHERNET_BUDGET_KBPS} kbit/s 未満に収めてください。コーデック自体は ${CODECS.pcmu.bitrateBps / 1000} kbit/s のままです。`,
      },
      hint: {
        en: 'The voice bits are fixed. What else is sent with every packet, and how can you send it less often?',
        ja: '音声のビット数は変わりません。パケットごとにほかに何が付いて送られ、それを送る回数はどうすれば減らせるでしょう。',
      },
      reached: g711.ethernetKbps < ETHERNET_BUDGET_KBPS,
      why: {
        en: `${packetMs} ms per packet: ${g711.packetsPerSecond} packets a second, each with ${HEADER_BYTES} + ${ETHERNET_BYTES} bytes of headers on ${g711.payloadBytes} bytes of voice, ${g711.ethernetKbps} kbit/s. ${g711Others.map((o) => `${o.ms} ms: ${o.kbps} kbit/s`).join('; ')}. Longer packets also wait longer to fill, which adds delay.`,
        ja: `1 パケット ${packetMs} ms なら毎秒 ${g711.packetsPerSecond} パケットで、${g711.payloadBytes} バイトの音声にそれぞれ ${HEADER_BYTES} + ${ETHERNET_BYTES} バイトのヘッダが付き、${g711.ethernetKbps} kbit/s です。${g711Others.map((o) => `${o.ms} ms なら ${o.kbps} kbit/s`).join('、')}。ただしパケットが長いほど音声をためる時間も延び、遅延が増えます。`,
      },
    },
    {
      id: 'loss-free-buffer',
      goal: {
        en: 'Find the smallest jitter buffer that plays every packet in time (no packet too late).',
        ja: 'すべてのパケットが間に合う（遅れるパケットが 0 個の）、いちばん小さいジッタバッファを見つけてください。',
      },
      hint: {
        en: 'The playout clock starts when the first packet arrives. How much later than that first packet does the latest one come?',
        ja: '再生の時計は最初のパケットが届いた時から動き出します。いちばん遅れるパケットは、最初のパケットよりどれだけ遅れて届くでしょう。',
      },
      reached: smallestLossFree(bufferMs),
      why: {
        en: `With ${bufferMs} ms, ${playout.late.length} of ${JITTER_MS.length} packets are late${oneLess ? `; with ${bufferMs - 1} ms, ${oneLess.late.length}` : ''}. The worst packet (#${worstIndex}) meets ${worstJitter} ms of extra delay and the first meets ${JITTER_MS[0]} ms, so the buffer must cover ${worstJitter - JITTER_MS[0]!} ms. Mouth to ear is then ${playout.mouthToEarMs} ms.`,
        ja: `${bufferMs} ms では ${JITTER_MS.length} 個中 ${playout.late.length} 個が遅れます${oneLess ? `（${bufferMs - 1} ms なら ${oneLess.late.length} 個）` : ''}。いちばん遅いパケット（#${worstIndex}）の余分な遅れは ${worstJitter} ms、最初のパケットは ${JITTER_MS[0]} ms なので、バッファは ${worstJitter - JITTER_MS[0]!} ms をまかなう必要があります。このとき口から耳までは ${playout.mouthToEarMs} ms です。`,
      },
      // Tolerance 0: the slider moves 1 ms at a time and the answer is exactly
      // the worst jitter minus the first packet's; 1 ms less loses a packet.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: LOSS_FREE_BUFFER_MS,
        tolerance: 0,
        question: {
          en: `First, estimate: what is the smallest buffer, in ms, with no packet too late? (The slider runs from ${BUFFER_RANGE_MS.min} to ${BUFFER_RANGE_MS.max} ms.)`,
          ja: `まず予想：遅れるパケットが 0 個になる、いちばん小さいバッファは何 ms？（スライダーは ${BUFFER_RANGE_MS.min}〜${BUFFER_RANGE_MS.max} ms）`,
        },
        gap: {
          en: `The ${BASE_DELAY_MS} ms every packet spends on the network is the same for all of them, so the buffer does not need it: playout starts when the first packet arrives. Only the spread counts: the worst extra delay (${worstJitter} ms) minus the first packet's (${JITTER_MS[0]} ms) is ${LOSS_FREE_BUFFER_MS} ms.`,
          ja: `どのパケットもネットワークで ${BASE_DELAY_MS} ms かかるのは同じなので、その分はバッファで待つ必要がありません。再生は最初のパケットが届いた時から始まります。効くのはばらつきだけで、いちばん大きい余分な遅れ（${worstJitter} ms）から最初のパケットの遅れ（${JITTER_MS[0]} ms）を引いた ${LOSS_FREE_BUFFER_MS} ms です。`,
        },
      },
    },
  ];
}
