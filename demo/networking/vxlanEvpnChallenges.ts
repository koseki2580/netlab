/**
 * Challenges for the VXLAN EVPN lesson (REQ-449): goals reached with the
 * lesson's send and VNI buttons, each checked against what the simulation
 * engine did with the ping — where it wrapped it, the VNI it carried, which
 * devices forwarded the UDP/4789 packet, and where and why it was dropped.
 *
 * The lesson's ARP-suppression toggle is not used: it changes only the
 * lesson's own EVPN calculation, never what the engine does.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, packetEndsWith, sendFresh, simChallenge } from './simChallengeKit';

/** Host B, the host the lesson pings from Host A. */
export const VXLAN_TARGET = '10.20.0.10';
const VXLAN_PORT = 4789;

/** The lesson's send, called by the page and by the tests alike: start over, then ping Host B. */
export function vxlanLessonActions(engine: Pick<SimulationEngine, 'clear' | 'reset' | 'ping'>) {
  return {
    send: async (): Promise<PacketTrace | null> => {
      const sent: { trace?: PacketTrace } = {};
      await sendFresh(engine, async () => {
        sent.trace = await engine.ping('host-a', VXLAN_TARGET);
      });
      return sent.trace ?? null;
    },
  };
}

/** What the engine did: the trace on screen, and the topology it ran on. */
export interface VxlanObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function vxlanObservation(
  state: SimulationState,
  topology: NetworkTopology,
): VxlanObservation {
  return { trace: currentTrace(state), topology };
}

interface VniDropFacts {
  readonly wrappedBy: string;
  readonly carried: number;
  readonly outerSrc: string;
  readonly outerDst: string;
  readonly underlay: readonly string[];
  readonly droppedBy: string;
  readonly ownVni: number | undefined;
  readonly reason: string;
}

/** A ping that crossed the underlay and was dropped at the far VTEP for its VNI. */
function droppedForVni(o: VxlanObservation): VniDropFacts | null {
  const { trace, topology } = o;
  if (!trace || !packetEndsWith(trace, 'drop', 'vxlan-vni-mismatch')) return null;
  const wrap = trace.hops.find((hop) => hop.tunnel?.stage === 'encap');
  const drop = trace.hops.find((hop) => hop.event === 'drop');
  if (wrap?.tunnel?.key === undefined || !drop) return null;
  const underlay = trace.hops
    .filter(
      (hop) =>
        hop.event === 'forward' &&
        hop.dstPort === VXLAN_PORT &&
        hop.nodeId !== wrap.nodeId &&
        hop.nodeId !== drop.nodeId,
    )
    .map((hop) => labelOf(topology, hop.nodeId));
  return {
    wrappedBy: labelOf(topology, wrap.nodeId),
    carried: wrap.tunnel.key,
    outerSrc: wrap.tunnel.outerSrc,
    outerDst: wrap.tunnel.outerDst,
    underlay: [...new Set(underlay)],
    droppedBy: labelOf(topology, drop.nodeId),
    ownVni: topology.nodes.find((node) => node.id === drop.nodeId)?.data.vtep?.vni,
    reason: drop.reason ?? '',
  };
}

export function vxlanEvpnChallenges(observation: VxlanObservation): Challenge[] {
  return [
    simChallenge({
      id: 'vni-drop',
      goal: {
        en: 'Make the ping cross the whole underlay to Leaf2 and still never reach Host B.',
        ja: 'ping がアンダーレイを越えて Leaf2 まで届くのに、Host B には届かないようにしてください。',
      },
      hint: {
        en: 'The Spine forwards by the outer addresses only. What inside the VXLAN header does Leaf2 check before it unwraps the frame?',
        ja: 'Spine は外側のアドレスだけを見て転送します。Leaf2 は包みを外す前に、VXLAN ヘッダの中の何を確かめるでしょうか？',
      },
      placeholder: {
        en: 'The receiving VTEP unwraps a frame only into a network it has: a VNI it does not have is dropped, however well the underlay delivered it.',
        ja: '受け取った VTEP は、自分が持っているネットワークにしかフレームを出しません。持っていない VNI なら、アンダーレイがどれだけ正しく届けても捨てられます。',
      },
      facts: droppedForVni(observation),
      why: (f) => {
        const own = f.ownVni === undefined ? '' : String(f.ownVni);
        const via = f.underlay.join(', ');
        return {
          en: `${f.wrappedBy} wrapped the ping in UDP/${VXLAN_PORT} from ${f.outerSrc} to ${f.outerDst} with VNI ${f.carried}.${via ? ` ${via} forwarded it by those outer addresses, never looking inside.` : ''} ${f.droppedBy} received it, but its own VNI is ${own}, not ${f.carried}, so it had no network to put the frame into and dropped it (${f.reason}).`,
          ja: `${f.wrappedBy} は ping を UDP/${VXLAN_PORT} で包み、${f.outerSrc} から ${f.outerDst} へ、VNI ${f.carried} を付けて送りました。${via ? `${via} は外側のアドレスだけを見て転送し、中は見ていません。` : ''}${f.droppedBy} は受け取りましたが、自分の VNI は ${own} で ${f.carried} ではありません。フレームを出すネットワークがないので捨てました（${f.reason}）。`,
        };
      },
    }),
  ];
}
