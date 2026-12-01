/**
 * Challenges for the MPLS L3VPN lesson (REQ-449): goals reached with the
 * lesson's PHP and label-table buttons, each checked against what the
 * simulation engine did with the ping the lesson sends — the label stack it
 * pushed, swapped and popped at each router, and where it dropped the packet.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketHop, PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, packetEndsWith, sendFresh, simChallenge } from './simChallengeKit';

/** CE2, the customer site the lesson pings from CE1. */
export const MPLS_TARGET = '10.0.2.10';

/**
 * The lesson's send, called by the page (on each new topology) and by the
 * tests alike: start over, so every router asks again, and ping CE2 from CE1.
 */
export function mplsLessonActions(engine: Pick<SimulationEngine, 'clear' | 'reset' | 'ping'>) {
  return {
    send: async (): Promise<PacketTrace | null> => {
      const sent: { trace?: PacketTrace } = {};
      await sendFresh(engine, async () => {
        sent.trace = await engine.ping('ce1', MPLS_TARGET);
      });
      return sent.trace ?? null;
    },
  };
}

/** What the engine did: the trace on screen and the devices' names. */
export interface MplsObservation {
  readonly trace: PacketTrace | null;
  readonly labelOf: (nodeId: string) => string;
}

/** The engine's state as the lesson reads it. */
export function mplsObservation(
  state: SimulationState,
  topology: NetworkTopology,
): MplsObservation {
  return { trace: currentTrace(state), labelOf: (nodeId) => labelOf(topology, nodeId) };
}

type LabelHop = PacketHop & { readonly mpls: NonNullable<PacketHop['mpls']> };

/** The label operations on the way there, before the reply (if any) starts back. */
function outboundLabelHops(trace: PacketTrace): LabelHop[] {
  const delivered = trace.hops.findIndex((hop) => hop.event === 'deliver');
  const outbound = delivered === -1 ? trace.hops : trace.hops.slice(0, delivered);
  return outbound.filter((hop): hop is LabelHop => hop.mpls !== undefined);
}

const stackText = (labels: readonly number[]) => labels.join(' / ');

interface TwoLabelsFacts {
  readonly pushedBy: string;
  readonly pushed: readonly number[];
  readonly core: string;
  readonly coreAction: string;
  readonly coreAfter: readonly number[];
  readonly egress: string;
  readonly arrived: readonly number[];
  readonly lookups: number;
}

/** A delivered ping whose egress router received more than the VPN label. */
function twoLabelsAtEgress(trace: PacketTrace | null): TwoLabelsFacts | null {
  if (!trace || trace.status !== 'delivered') return null;
  const ops = outboundLabelHops(trace);
  const push = ops.find((hop) => hop.mpls.action === 'push');
  const egressId = ops[ops.length - 1]?.nodeId;
  const atEgress = ops.filter((hop) => hop.nodeId === egressId);
  const core = ops.find((hop) => hop.nodeId !== push?.nodeId && hop.nodeId !== egressId);
  const arrived = atEgress[0]?.mpls.before ?? [];
  if (!push || !core || !egressId || arrived.length < 2) return null;
  return {
    pushedBy: push.nodeId,
    pushed: push.mpls.after,
    core: core.nodeId,
    coreAction: core.mpls.action,
    coreAfter: core.mpls.after,
    egress: egressId,
    arrived,
    lookups: atEgress.length,
  };
}

interface LostFacts {
  readonly pushedBy: string;
  readonly pushed: readonly number[];
  readonly router: string;
  readonly received: readonly number[];
  readonly reason: string;
}

/** A ping dropped in the core because a router had no entry for the label on top. */
function lostInCore(trace: PacketTrace | null): LostFacts | null {
  if (!trace || !packetEndsWith(trace, 'drop', 'mpls-no-label')) return null;
  const ops = outboundLabelHops(trace);
  const push = ops.find((hop) => hop.mpls.action === 'push');
  const drop = ops.find((hop) => hop.event === 'drop');
  if (!push || !drop) return null;
  return {
    pushedBy: push.nodeId,
    pushed: push.mpls.after,
    router: drop.nodeId,
    received: drop.mpls.before,
    reason: drop.reason ?? '',
  };
}

export function mplsL3vpnChallenges(observation: MplsObservation): Challenge[] {
  const { trace, labelOf: nameOf } = observation;

  return [
    simChallenge({
      id: 'two-labels-at-pe2',
      goal: {
        en: 'Make PE2 receive the packet still carrying two labels, and still deliver it to CE2.',
        ja: 'PE2 にパケットがラベルを 2 つ付けたまま届き、それでも CE2 まで届くようにしてください。',
      },
      hint: {
        en: 'Who removes the transport label, and when? What does PE2 ask its neighbour to do with it?',
        ja: 'トランスポートラベルを外すのは誰で、いつでしょうか？ PE2 は手前のルータに何を頼んでいるでしょうか？',
      },
      placeholder: {
        en: 'Without PHP, the router before the egress swaps the transport label instead of removing it, so the egress router looks up two labels.',
        ja: 'PHP がなければ、出口の手前のルータはトランスポートラベルを外さずに付け替えます。だから出口のルータはラベルを 2 回調べます。',
      },
      facts: twoLabelsAtEgress(trace),
      why: (f) => ({
        en: `${nameOf(f.pushedBy)} pushed ${stackText(f.pushed)}. ${nameOf(f.core)} did a ${f.coreAction} and sent ${stackText(f.coreAfter)}, so ${nameOf(f.egress)} received ${stackText(f.arrived)} and made ${f.lookups} label lookups: one to remove the transport label ${f.arrived[0]}, one for the VPN label ${f.arrived[f.arrived.length - 1]} that picks the customer’s VRF. With PHP on, ${nameOf(f.core)} removes the transport label one hop early and ${nameOf(f.egress)} saves the first lookup.`,
        ja: `${nameOf(f.pushedBy)} が ${stackText(f.pushed)} を付けました。${nameOf(f.core)} は ${f.coreAction} を行って ${stackText(f.coreAfter)} を送ったので、${nameOf(f.egress)} には ${stackText(f.arrived)} が届き、ラベルを ${f.lookups} 回調べました。1 回目でトランスポートラベル ${f.arrived[0]} を外し、2 回目で VPN ラベル ${f.arrived[f.arrived.length - 1]} から顧客の VRF を選びます。PHP が有効なら ${nameOf(f.core)} が 1 つ手前でトランスポートラベルを外すので、${nameOf(f.egress)} は 1 回目の検索をしなくて済みます。`,
      }),
    }),
    simChallenge({
      id: 'lost-in-core',
      goal: {
        en: 'Make the packet die inside the provider’s core, while both PEs still know the customer route.',
        ja: '両方の PE が顧客の経路を知ったままで、パケットがプロバイダのコアの中で消えるようにしてください。',
      },
      hint: {
        en: 'A core router never reads the customer’s address. What does it read instead, and where does it look that up?',
        ja: 'コアのルータは顧客のアドレスを読みません。代わりに何を読み、それをどこで調べるでしょうか？',
      },
      placeholder: {
        en: 'A core router forwards by the top label only, looked up in its label table. With no entry for that label, it can only drop the packet.',
        ja: 'コアのルータは、いちばん上のラベルだけをラベル表で調べて転送します。そのラベルの登録がなければ、パケットを捨てるしかありません。',
      },
      facts: lostInCore(trace),
      why: (f) => ({
        en: `${nameOf(f.pushedBy)} pushed ${stackText(f.pushed)} and sent it on. ${nameOf(f.router)} received ${stackText(f.received)}, looked up only the top label, ${f.received[0]}, found no entry in its label table and dropped the packet (${f.reason}). It never read the IP address ${MPLS_TARGET} underneath, so the routes the PEs still hold could not help.`,
        ja: `${nameOf(f.pushedBy)} は ${stackText(f.pushed)} を付けて送り出しました。${nameOf(f.router)} は ${stackText(f.received)} を受け取り、いちばん上のラベル ${f.received[0]} だけをラベル表で調べましたが、登録がないのでパケットを捨てました（${f.reason}）。下にある IP アドレス ${MPLS_TARGET} は読まないので、PE が持っている経路は役に立ちません。`,
      }),
    }),
  ];
}
