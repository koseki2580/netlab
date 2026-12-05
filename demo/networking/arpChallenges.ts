/**
 * Challenges for the ARP lesson (REQ-449): goals reached by sending, each
 * checked against what the simulation engine did on the learner's last send —
 * its trace and the ARP tables it kept — not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { ARP_LOCAL, type ArpScene } from './arpScenes';
import {
  arpAsks,
  askedIp,
  currentTrace,
  labelOf,
  sendFresh,
  sendKeeping,
  simChallenge,
} from './simChallengeKit';

/** The Server the routed scene sends to. */
export const ARP_ROUTED_TARGET = '203.0.113.10';

/**
 * The lesson's two send buttons, called by the page and by the tests alike.
 * "▶ Send" starts over, so every device asks again; "Send again, keeping the
 * tables" keeps what each device learned.
 */
export function arpLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset' | 'ping'>,
  scene: ArpScene,
) {
  const target = scene === 'local' ? ARP_LOCAL.target : ARP_ROUTED_TARGET;
  const ping = () => engine.ping('client-1', target);
  return {
    send: () => sendFresh(engine, ping),
    sendAgain: () => sendKeeping(engine, ping),
  };
}

/** What the engine did: the trace on screen, the tables it kept, and the devices' names. */
export interface ArpObservation {
  readonly trace: PacketTrace | null;
  readonly arpTables: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly labelOf: (nodeId: string) => string;
}

/** The engine's state as the lesson reads it. */
export function arpObservation(state: SimulationState, topology: NetworkTopology): ArpObservation {
  return {
    trace: currentTrace(state),
    arpTables: state.nodeArpTables ?? {},
    labelOf: (nodeId) => labelOf(topology, nodeId),
  };
}

const destinationIp = (trace: PacketTrace) => trace.hops[0]?.dstIp;

/** A delivered send on which no device asked by ARP. */
function askedNothing(trace: PacketTrace | null): trace is PacketTrace {
  return trace !== null && trace.status === 'delivered' && arpAsks(trace).length === 0;
}

/** A delivered send on which the sender asked for the destination's own address. */
function askedForTarget(trace: PacketTrace | null): trace is PacketTrace {
  return (
    trace !== null &&
    trace.status === 'delivered' &&
    arpAsks(trace, { by: trace.srcNodeId }).some((hop) => askedIp(hop) === destinationIp(trace))
  );
}

/** What each device that sent the frame on already knew, in the order the trace met them. */
function knownOnTheWay(
  observation: ArpObservation,
  trace: PacketTrace,
): { name: string; entries: string[] }[] {
  const senders = trace.hops
    .filter((hop) => hop.event === 'create' || hop.event === 'forward')
    .map((hop) => hop.nodeId);
  return [...new Set(senders)].flatMap((nodeId) => {
    const entries = Object.entries(observation.arpTables[nodeId] ?? {});
    return entries.length === 0
      ? []
      : [
          {
            name: observation.labelOf(nodeId),
            entries: entries.map(([ip, mac]) => `${ip} → ${mac}`),
          },
        ];
  });
}

export function arpChallenges(observation: ArpObservation): Challenge[] {
  const { trace, labelOf: nameOf } = observation;

  return [
    simChallenge({
      id: 'no-question',
      goal: {
        en: 'Make a send reach its destination with no ARP question at all.',
        ja: 'ARP の質問を一度もせずに、送ったものが相手に届くようにしてください。',
      },
      hint: {
        en: 'A device asks only for a number it does not have. What does each device keep after an answer, and which button keeps it?',
        ja: '機器が聞くのは、まだ持っていない番号だけです。答えを聞いたあと、機器は何を覚えていて、どのボタンならそれが残るでしょうか？',
      },
      placeholder: {
        en: 'A device that already has the MAC address in its ARP table sends at once, without asking.',
        ja: 'ARP テーブルに MAC アドレスをもう持っている機器は、聞かずにすぐ送ります。',
      },
      facts: askedNothing(trace) ? trace : null,
      why: (sent) => {
        const devices = knownOnTheWay(observation, sent);
        const known = devices.map((d) => `${d.name}: ${d.entries.join(', ')}`).join('; ');
        const knownJa = devices.map((d) => `${d.name}：${d.entries.join('、')}`).join('／');
        const steps = sent.hops.length;
        return {
          en: `Every device that sent the frame on already had the number it needed in its ARP table — ${known} — so the engine sent it in ${steps} steps with no ARP-REQ among them. A real device keeps these answers for a few minutes for exactly this reason.`,
          ja: `フレームを送り出した機器は、どれも必要な番号を ARP テーブルにもう持っていました（${knownJa}）。そのため ${steps} ステップのうちに ARP-REQ は 1 つもありません。本物の機器が答えを数分のあいだ覚えておくのは、このためです。`,
        };
      },
    }),
    simChallenge({
      id: 'ask-target',
      goal: {
        en: 'Make the Client ask by ARP for the machine it sends to itself, not for the Router.',
        ja: 'Client が Router ではなく、送る相手の機器そのものを ARP で聞くようにしてください。',
      },
      hint: {
        en: 'The Client asks for the next device it hands to. When is that the destination itself?',
        ja: 'Client が聞くのは、次に渡す機器です。それが送る相手そのものになるのは、どんなときでしょうか？',
      },
      placeholder: {
        en: 'A device asks for the destination itself only when it is on the same network.',
        ja: '機器が相手そのものを聞くのは、相手が同じネットワークにいるときだけです。',
      },
      facts: askedForTarget(trace) ? trace : null,
      why: (sent) => {
        const targetIp = destinationIp(sent) ?? '';
        const question = arpAsks(sent, { forIp: targetIp })[0];
        const answer = sent.hops.find(
          (hop) => hop.event === 'arp-reply' && hop.nodeId === sent.dstNodeId,
        );
        const answeredMac = answer?.arpFrame?.payload.senderMac ?? answer?.srcMac ?? '';
        const thrownAway = (question?.flood?.copies ?? [])
          .filter((copy) => copy.outcome === 'discarded')
          .map((copy) => nameOf(copy.toNodeId));
        const sender = nameOf(sent.srcNodeId);
        const receiver = nameOf(sent.dstNodeId);
        return {
          en: `${receiver} (${targetIp}) is on the ${sender}’s own network, so the ${sender} handed the frame straight to it: it asked “who has ${targetIp}?” and ${receiver} answered with ${answeredMac}.${thrownAway.length > 0 ? ` ${thrownAway.join(', ')} heard the question too and threw it away: it was not the one asked.` : ''} For an address on another network, the ${sender} asks for the Router instead.`,
          ja: `${receiver}（${targetIp}）は ${sender} と同じネットワークにいるので、${sender} はフレームを直接渡しました。「${targetIp} の持ち主は？」と聞き、${receiver} が ${answeredMac} と答えています。${thrownAway.length > 0 ? `${thrownAway.join('、')} も質問を聞きましたが、聞かれたのは自分ではないので捨てました。` : ''}別のネットワークのアドレスなら、${sender} は代わりに Router を聞きます。`,
        };
      },
    }),
  ];
}
