/**
 * The answers and reasons of the MPLS L3VPN (REQ-641) and VXLAN EVPN (REQ-642)
 * lessons, read from what the simulator did with the lesson's ping.
 */
import type { PacketHop, PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import type { Bilingual } from '../components/LessonChallenges';
import type { PredictQuestion } from './PredictAndSend';
import { MPLS_TARGET, type MplsRouter } from './mplsL3vpnChallenges';
import { labelOf } from './simChallengeKit';
import { VXLAN_TARGET } from './vxlanEvpnChallenges';

const stackText = (labels: readonly number[]) => labels.join(' / ');
const same = (text: string): Bilingual => ({ en: text, ja: text });

// ── MPLS ─────────────────────────────────────────────────────────────────────

export interface MplsRun {
  readonly intoP: readonly number[];
  readonly intoPe2: readonly number[];
  readonly delivered: boolean;
  /** The router that dropped the ping or its answer, and the labels it found on it. */
  readonly drop: {
    readonly nodeId: string;
    readonly label: string;
    readonly stack: readonly number[];
    readonly reply: boolean;
  } | null;
}

export function readMplsRun(trace: PacketTrace | null, topology: NetworkTopology): MplsRun | null {
  if (!trace) return null;
  const labelHop = (nodeId: string) =>
    trace.hops.find((hop) => hop.nodeId === nodeId && hop.mpls && hop.event !== 'drop');
  const drop = trace.hops.find((hop) => hop.event === 'drop');
  return {
    intoP: labelHop('pe1')?.mpls?.after ?? [],
    intoPe2: labelHop('p1')?.mpls?.after ?? [],
    delivered: trace.status === 'delivered',
    drop: drop
      ? {
          nodeId: drop.nodeId,
          label: labelOf(topology, drop.nodeId),
          stack: drop.mpls?.before ?? [],
          reply: trace.hops.some((hop) => hop.event === 'deliver' && hop.nodeId === 'ce2'),
        }
      : null,
  };
}

/** The lesson's question: the labels between P and PE2, or where the packet stops. */
export function mplsQuestion(cleared: MplsRouter | null, run: MplsRun | null): PredictQuestion {
  if (cleared) {
    return {
      id: 'stop',
      question: {
        en: 'CE1 pings CE2 with that label table empty. Where does the ping, or its answer, stop?',
        ja: 'そのラベル表が空のまま、CE1 が CE2 に ping します。ping かその返事は、どこで止まる？',
      },
      options: [
        { id: 'pe1', label: same('PE1') },
        { id: 'p1', label: same('P') },
        { id: 'pe2', label: same('PE2') },
        {
          id: 'none',
          label: { en: 'Nowhere: CE1 gets its answer', ja: '止まらず、CE1 に返事が届く' },
        },
      ],
      answer: run ? (run.drop?.nodeId ?? 'none') : undefined,
    };
  }
  return {
    id: 'stack',
    question: {
      en: 'CE1 pings CE2. Which labels are on the packet between P and PE2? (outer / inner)',
      ja: 'CE1 が CE2 に ping します。P と PE2 の間でパケットに付いているラベルは？（外側 / 内側）',
    },
    options: [
      { id: '16001-24010', label: same('16001 / 24010') },
      { id: '16002-24010', label: same('16002 / 24010') },
      { id: '3-24010', label: same('3 / 24010') },
      { id: '24010', label: { en: '24010 only', ja: '24010 だけ' } },
    ],
    answer: run ? run.intoPe2.join('-') : undefined,
  };
}

export function mplsWhy(run: MplsRun): Bilingual {
  if (run.drop) {
    const { label, stack, reply } = run.drop;
    const top = stack[0];
    return reply
      ? {
          en: `The ping reached CE2. Its answer goes back on another label path, with other labels, and ${label} received it with ${stackText(stack)}, found no entry for ${top} in its label table and dropped it. The way there never looks in ${label}’s label table: ${label} only adds labels to it.`,
          ja: `ping は CE2 に届きました。返事は別のラベルの道を、別のラベルで戻ります。${label} は ${stackText(stack)} の付いた返事を受け取りましたが、ラベル表に ${top} の行がないので捨てました。行きのパケットは ${label} のラベル表を使いません。${label} はラベルを付けるだけだからです。`,
        }
      : {
          en: `${label} received the ping with ${stackText(stack)} on it, looked up the top label, ${top}, found no entry and dropped it. It does not fall back to the IP address ${MPLS_TARGET} under the labels.`,
          ja: `${label} は ${stackText(stack)} の付いた ping を受け取り、いちばん外側の ${top} を調べましたが、行がないので捨てました。ラベルの下にある IP アドレス ${MPLS_TARGET} で探し直すことはありません。`,
        };
  }
  if (run.intoPe2.length < run.intoP.length) {
    return {
      en: `PE1 sent ${stackText(run.intoP)}: ${run.intoP[0]} is the label P advertised. PE2 had advertised label 3, so P removed ${run.intoP[0]} and put nothing in its place (penultimate hop popping, PHP). Only ${stackText(run.intoPe2)} reached PE2, which needs one lookup: that label names customer blue’s routing table. Label 3 itself was never on a link.`,
      ja: `PE1 は ${stackText(run.intoP)} を付けて送りました。${run.intoP[0]} は P が知らせたラベルです。PE2 が知らせたのはラベル 3 なので、P は ${run.intoP[0]} を外し、代わりは付けません（最後から 2 番目のホップで外す PHP）。PE2 に届くのは ${stackText(run.intoPe2)} だけで、検索は 1 回で済みます。このラベルが顧客 blue の経路表を示すからです。3 というラベルが回線に流れることはありません。`,
    };
  }
  return {
    en: `PE1 sent ${stackText(run.intoP)}: ${run.intoP[0]} is the label P advertised. PE2 had advertised a real label, ${run.intoPe2[0]}, so P put that in place of ${run.intoP[0]}. The inner label, ${run.intoPe2[1]}, was not touched. PE2 now needs two lookups: ${run.intoPe2[0]}, its own, which it removes, then ${run.intoPe2[1]}, which names customer blue’s routing table. Advertising label 3 saves the first.`,
    ja: `PE1 は ${stackText(run.intoP)} を付けて送りました。${run.intoP[0]} は P が知らせたラベルです。PE2 が知らせたのは普通のラベル ${run.intoPe2[0]} なので、P は ${run.intoP[0]} をそれに付け替えます。内側の ${run.intoPe2[1]} には触りません。PE2 の検索は 2 回になります。まず自分のラベル ${run.intoPe2[0]} を調べて外し、次に ${run.intoPe2[1]} で顧客 blue の経路表を選びます。ラベル 3 を知らせておけば、1 回目が要らなくなります。`,
  };
}

// ── VXLAN ────────────────────────────────────────────────────────────────────

export interface VxlanRun {
  readonly outerSrc: string;
  readonly outerDst: string;
  readonly innerSrc: string;
  readonly innerDst: string;
  readonly vni: number;
  readonly leaf2Vni: number;
  readonly end: 'host-b' | 'leaf1' | 'spine' | 'leaf2';
}

export function readVxlanRun(trace: PacketTrace | null, leaf2Vni: number): VxlanRun | null {
  const wrap = trace?.hops.find((hop: PacketHop) => hop.tunnel?.stage === 'encap')?.tunnel;
  if (!trace || !wrap || wrap.key === undefined) return null;
  const drop = trace.hops.find((hop) => hop.event === 'drop')?.nodeId;
  return {
    outerSrc: wrap.outerSrc,
    outerDst: wrap.outerDst,
    innerSrc: wrap.innerSrc,
    innerDst: wrap.innerDst,
    vni: wrap.key,
    leaf2Vni,
    end: drop === 'leaf1' || drop === 'spine' || drop === 'leaf2' ? drop : 'host-b',
  };
}

export function vxlanQuestion(
  leaf1Vni: number,
  leaf2Vni: number,
  run: VxlanRun | null,
): PredictQuestion {
  return {
    id: 'end',
    question: {
      en: `Host A pings Host B with Leaf1 on VNI ${leaf1Vni} and Leaf2 on VNI ${leaf2Vni}. Where does the ping end?`,
      ja: `Leaf1 の VNI が ${leaf1Vni}、Leaf2 の VNI が ${leaf2Vni} のとき、Host A から Host B への ping はどこまで行く？`,
    },
    options: [
      {
        id: 'leaf1',
        label: {
          en: 'At Leaf1: it sends only to a leaf on its own VNI',
          ja: 'Leaf1 で止まる。同じ VNI のリーフにしか送らない',
        },
      },
      {
        id: 'spine',
        label: {
          en: `At the Spine: it has no route to ${VXLAN_TARGET}`,
          ja: `Spine で止まる。${VXLAN_TARGET} への経路がない`,
        },
      },
      { id: 'leaf2', label: { en: 'At Leaf2, which drops it', ja: 'Leaf2 で捨てられる' } },
      { id: 'host-b', label: { en: 'Host B gets it', ja: 'Host B に届く' } },
    ],
    answer: run?.end,
  };
}

/** Outer IPv4 20, UDP 8, VXLAN 8 and the inner Ethernet header 14 (RFC 7348 §5). */
const VXLAN_ADDED_BYTES = 20 + 8 + 8 + 14;

export function vxlanWhy(run: VxlanRun): Bilingual {
  const crossed: Bilingual = {
    en: `Leaf1 wrapped the ping with VNI ${run.vni} and sent it from ${run.outerSrc} to ${run.outerDst}, UDP port 4789. The Spine forwarded it by that outer address; it has no route to ${run.innerDst} and did not need one.`,
    ja: `Leaf1 は ping を VNI ${run.vni} で包み、${run.outerSrc} から ${run.outerDst} の UDP ポート 4789 へ送りました。Spine はこの外側のアドレスだけを見て転送しました。${run.innerDst} への経路はありませんが、必要もありません。`,
  };
  return run.end === 'host-b'
    ? {
        en: `${crossed.en} Leaf2 is on VNI ${run.leaf2Vni} too, so it unwrapped the ping and routed it to Host B. The wrapping makes the IP packet ${VXLAN_ADDED_BYTES} bytes longer (outer IPv4 20, UDP 8, VXLAN 8, inner Ethernet header 14), which is why fabrics use a larger MTU.`,
        ja: `${crossed.ja}Leaf2 の VNI も ${run.leaf2Vni} なので、包みを外して Host B へルーティングしました。包むと IP パケットは ${VXLAN_ADDED_BYTES} バイト長くなります（外側の IPv4 20、UDP 8、VXLAN 8、内側の Ethernet ヘッダ 14）。ファブリックで MTU を大きくするのはこのためです。`,
      }
    : {
        en: `${crossed.en} Leaf2 read VNI ${run.vni}, but the network it knows is ${run.leaf2Vni}: it had nowhere to put the packet and dropped it, and no error went back. Here the two numbers are set by hand; in a real EVPN fabric the Type-5 route itself tells Leaf1 which VNI to send with (RFC 9136).`,
        ja: `${crossed.ja}Leaf2 は VNI ${run.vni} を読み取りましたが、知っているネットワークは ${run.leaf2Vni} だけです。渡す先がないので捨て、エラーも返しません。ここでは 2 つの番号を手で設定しています。実際の EVPN ファブリックでは、どの VNI で送るかを Type-5 経路そのものが Leaf1 に知らせます（RFC 9136）。`,
      };
}
