/**
 * The GRE lesson (REQ-640): its send, what the simulator did with the ping put
 * into answers and words, and its challenges, checked by the same trace.
 */
import { serializeGreHeader } from '../../src/layers/l3-network/tunneling/GreHeader';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace } from '../../src/types/simulation';
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import { packetEndsWith, sendFresh, simChallenge } from './simChallengeKit';

/** Host B, which the lesson pings from Host A. */
export const GRE_TARGET = '10.0.1.10';
export const GRE_START_KEY = 100;
export const GRE_KEYS = [100, 200, 300] as const;

/** Protocol type 0x0800: the packet inside is IPv4 (RFC 2784 §2.4). */
const ETHERTYPE_IPV4 = 0x0800;
const OUTER_IPV4_BYTES = 20;

/** The GRE header's length with its Key field (RFC 2890 §2), as the simulator writes it. */
export const GRE_HEADER_BYTES = serializeGreHeader({
  protocolType: ETHERTYPE_IPV4,
  key: GRE_START_KEY,
}).length;
/** What the tunnel adds to the IP packet. */
export const GRE_ADDED_BYTES = OUTER_IPV4_BYTES + GRE_HEADER_BYTES;

export function greLessonActions(engine: Pick<SimulationEngine, 'clear' | 'reset' | 'ping'>) {
  return {
    send: async (): Promise<PacketTrace | null> => {
      const sent: { trace?: PacketTrace } = {};
      await sendFresh(engine, async () => {
        sent.trace = await engine.ping('host-a', GRE_TARGET);
      });
      return sent.trace ?? null;
    },
  };
}

/** The two answers: the address the underlay router read, and where the ping ended. */
export interface GreRun {
  readonly read: 'inner' | 'outer' | 'tunnel';
  readonly end: 'underlay' | 'site-b' | 'host-b';
  readonly outerSrc: string;
  readonly outerDst: string;
  readonly innerSrc: string;
  readonly innerDst: string;
  readonly key: number;
  readonly siteBKey: number;
}

export function readGreRun(trace: PacketTrace | null, siteBKey: number): GreRun | null {
  const wrap = trace?.hops.find((hop) => hop.tunnel?.stage === 'encap')?.tunnel;
  const underlay = trace?.hops.find((hop) => hop.nodeId === 'internet' && hop.protocol === 'GRE');
  if (!trace || !wrap || wrap.key === undefined || !underlay) return null;
  const reached = trace.hops.some((hop) => hop.nodeId === 'host-b' && hop.event === 'deliver');
  return {
    read:
      underlay.dstIp === wrap.innerDst
        ? 'inner'
        : underlay.dstIp === wrap.outerDst
          ? 'outer'
          : 'tunnel',
    end: reached
      ? 'host-b'
      : trace.hops.some((hop) => hop.nodeId === 'r2' && hop.event === 'drop')
        ? 'site-b'
        : 'underlay',
    outerSrc: wrap.outerSrc,
    outerDst: wrap.outerDst,
    innerSrc: wrap.innerSrc,
    innerDst: wrap.innerDst,
    key: wrap.key,
    siteBKey,
  };
}

export function greWhy(run: GreRun): Bilingual {
  const crossed: Bilingual = {
    en: `The Underlay router read only the outer header, ${run.outerSrc} → ${run.outerDst}, and forwarded it by its route to 198.51.100.4/30. It has no route to ${run.innerDst} and never looked for one: that address is part of the data it carries.`,
    ja: `Underlay のルータが読んだのは外側のヘッダ ${run.outerSrc} → ${run.outerDst} だけで、198.51.100.4/30 への経路に従って転送しました。${run.innerDst} への経路は持っていませんが、調べてもいません。そのアドレスは、運んでいるデータの一部だからです。`,
  };
  if (run.end === 'host-b') {
    return {
      en: `${crossed.en} Site B found its own key, ${run.key}, took the outer headers off and sent the original packet to Host B. On the way the packet was ${GRE_ADDED_BYTES} bytes longer (outer IPv4 header ${OUTER_IPV4_BYTES}, GRE header with the key ${GRE_HEADER_BYTES}), so over links that take 1500 bytes the packet inside can be at most ${1500 - GRE_ADDED_BYTES}.`,
      ja: `${crossed.ja}Site B は自分と同じキー ${run.key} を見つけ、外側のヘッダを外して、元のパケットを Host B へ送りました。途中のパケットは ${GRE_ADDED_BYTES} バイト長くなっています（外側の IPv4 ヘッダ ${OUTER_IPV4_BYTES}、キー付きの GRE ヘッダ ${GRE_HEADER_BYTES}）。だから 1500 バイトまでのリンクなら、中に入れられるパケットは ${1500 - GRE_ADDED_BYTES} バイトまでです。`,
    };
  }
  return {
    en: `${crossed.en} Site B read key ${run.key} in the GRE header, but its tunnel uses ${run.siteBKey}, so the packet belongs to no tunnel it has and it dropped it. Site A only writes its own key; it cannot see what Site B expects, and nothing comes back to say so: Host A just gets no answer.`,
    ja: `${crossed.ja}Site B は GRE ヘッダにキー ${run.key} を読み取りましたが、自分のトンネルのキーは ${run.siteBKey} です。どのトンネルのパケットでもないので捨てました。Site A は自分のキーを書くだけで、Site B が何を待っているかは分かりません。捨てたという知らせも戻らないので、Host A には返事が来ないだけです。`,
  };
}

export function greChallenges(trace: PacketTrace | null, siteBKey: number): Challenge[] {
  const run = readGreRun(trace, siteBKey);
  return [
    simChallenge({
      id: 'gre-key-drop',
      goal: {
        en: 'Make the ping cross the whole underlay, yet never reach Host B.',
        ja: 'ping がアンダーレイを最後まで越えたのに、Host B には届かないようにしてください。',
      },
      hint: {
        en: 'The router in the middle never reads the GRE header. Who does, and what does it compare?',
        ja: '途中のルータは GRE ヘッダを読みません。読むのはだれで、何と比べるでしょうか？',
      },
      placeholder: {
        en: 'Only the far end of the tunnel reads the key.',
        ja: 'キーを読むのは、トンネルの反対側の端だけです。',
      },
      facts:
        run && trace && packetEndsWith(trace, 'drop', 'gre-key-mismatch') && run.end === 'site-b'
          ? run
          : null,
      why: (f) => ({
        en: `The packet to ${f.outerDst} arrived: the underlay did its job. Site B then read key ${f.key}, compared it with its own ${f.siteBKey} and dropped the packet (gre-key-mismatch). A tunnel can fail while the network under it works.`,
        ja: `${f.outerDst} あてのパケットは届いたので、アンダーレイは役目を果たしています。そのあと Site B がキー ${f.key} を自分の ${f.siteBKey} と比べ、捨てました（gre-key-mismatch）。下のネットワークが動いていても、トンネルだけが使えないことがあります。`,
      }),
    }),
    simChallenge({
      id: 'gre-rekeyed',
      goal: {
        en: `Deliver the ping to Host B with neither end using key ${GRE_START_KEY}.`,
        ja: `どちらの端もキー ${GRE_START_KEY} を使わずに、ping を Host B へ届けてください。`,
      },
      hint: {
        en: 'What has to be the same at both ends, and what does its value mean?',
        ja: '両方の端で同じでなければならないのは何で、その値自体に意味はあるでしょうか？',
      },
      placeholder: {
        en: 'The key is only a number both ends agree on.',
        ja: 'キーは、両端が同じにしておくだけの番号です。',
      },
      facts: run?.end === 'host-b' && run.key !== GRE_START_KEY ? run : null,
      why: (f) => ({
        en: `Both ends use ${f.key}, so Site B recognised the packet and unwrapped it. The number itself means nothing: it only tells one tunnel (or flow) between the same two addresses from another.`,
        ja: `両端とも ${f.key} なので、Site B は自分のトンネルのパケットだと分かり、外側を外しました。数字そのものに意味はなく、同じ 2 つのアドレスの間にあるトンネル（や通信の流れ）を見分けるためのものです。`,
      }),
    }),
  ];
}
