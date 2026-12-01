/**
 * Challenges for the ICMP lesson (REQ-449): goals reached by sending the
 * lesson's situations, each checked against what the simulation engine did
 * with the last send — which device answered Host A, from which address, with
 * which ICMP message.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  ICMP_ABSENT_IP,
  ICMP_SENDER,
  ICMP_TARGET_IP,
  ICMP_UNROUTED_IP,
  readIcmpOutcome,
  type IcmpCaseId,
} from './icmpLesson';
import { buildEchoPacket } from './pmtud';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

/**
 * The lesson's send button, called by the page and by the tests alike: the
 * send of one situation. Returns the trace the page reads the answer from.
 */
export function icmpLessonActions(
  engine: Pick<SimulationEngine, 'ping' | 'send' | 'getState'>,
  topology: NetworkTopology,
) {
  return {
    send: async (caseId: IcmpCaseId): Promise<PacketTrace | null> => {
      if (caseId === 'echo') return engine.ping(ICMP_SENDER, ICMP_TARGET_IP);
      if (caseId === 'ttl') return engine.ping(ICMP_SENDER, ICMP_TARGET_IP, { ttl: 1 });
      if (caseId === 'no-route') return engine.ping(ICMP_SENDER, ICMP_UNROUTED_IP);
      if (caseId === 'no-host') return engine.ping(ICMP_SENDER, ICMP_ABSENT_IP);
      // 1,472 bytes of data + 8 of ICMP header + 20 of IP header = 1,500, with DF set.
      const packet = buildEchoPacket(topology, true, 1472);
      if (!packet) return null;
      await engine.send(packet);
      return engine.getState().traces.find((candidate) => candidate.packetId === packet.id) ?? null;
    },
  };
}

/** What the engine did with the last send. */
export interface IcmpObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function icmpObservation(
  state: SimulationState,
  topology: NetworkTopology,
): IcmpObservation {
  return { trace: currentTrace(state), topology };
}

const isRouter = (topology: NetworkTopology, nodeId: string) =>
  topology.nodes.find((node) => node.id === nodeId)?.data.role === 'router';

/** The ICMP error that reached Host A, the device that sent it, and the routers before it. */
function errorAnswer(observation: IcmpObservation) {
  const { trace, topology } = observation;
  if (!trace) return null;
  const outcome = readIcmpOutcome(trace, ICMP_SENDER);
  if (outcome.kind === 'nothing' || outcome.kind === 'echo-reply') return null;
  const replyStart = trace.hops.findIndex((hop, at) => at > 0 && hop.event === 'create');
  const answerer = trace.hops[replyStart]?.nodeId;
  const routers = [
    ...new Set(
      trace.hops
        .slice(0, replyStart)
        .filter((hop) => isRouter(topology, hop.nodeId))
        .map((hop) => hop.nodeId),
    ),
  ];
  if (!answerer) return null;
  return {
    ...outcome,
    answerer,
    passedBy: routers.filter((id) => id !== answerer).map((id) => labelOf(topology, id)),
  };
}

export function icmpChallenges(observation: IcmpObservation): Challenge[] {
  const answer = errorAnswer(observation);
  return [
    simChallenge({
      id: 'farther-router',
      goal: {
        en: 'Get an ICMP error from a router that is not the first one on the way.',
        ja: '途中の最初のルータではないルータから、ICMP のエラーが返ってくるようにしてください。',
      },
      hint: {
        en: 'Which router answers: the first one the packet meets, or the one where it cannot go on?',
        ja: '答えるのはどのルータでしょうか。パケットが最初に出会うルータか、それとも先へ進めなくなったルータか？',
      },
      placeholder: {
        en: 'The router that answers is the one where the packet stops, wherever it is on the path.',
        ja: '答えるのは、パケットが止まったルータです。経路のどこにあっても同じです。',
      },
      facts: answer && answer.passedBy.length > 0 ? answer : null,
      why: (facts) => {
        const passed = facts.passedBy.join(', ');
        return {
          en: `${facts.fromDevice} answered from ${facts.from} with ICMP type ${facts.type}, code ${facts.code}. ${passed} had passed the packet on — it could — so it had nothing to report. An ICMP error comes from the router where the packet could not go on, and Host A learns from the address which router that was.`,
          ja: `${facts.fromDevice} が ${facts.from} から ICMP タイプ ${facts.type}、コード ${facts.code} で答えました。${passed} はパケットを先へ渡せたので、知らせることがありませんでした。ICMP のエラーは、パケットが先へ進めなかったルータから届きます。Host A はそのアドレスで、どのルータだったかを知ります。`,
        };
      },
    }),
    simChallenge({
      id: 'carries-number',
      goal: {
        en: 'Get an ICMP error that tells Host A a number to use on its next packet.',
        ja: '次のパケットで使う数を Host A に教える ICMP のエラーが返ってくるようにしてください。',
      },
      hint: {
        en: 'Most errors only say what went wrong. Which problem can the sender fix by changing its packet?',
        ja: 'たいていのエラーは、何がまずかったかを伝えるだけです。送り主がパケットを変えれば直せる問題はどれでしょうか？',
      },
      placeholder: {
        en: 'One ICMP error carries the size that would have fitted.',
        ja: '収まったはずの大きさを載せてくる ICMP のエラーが 1 つあります。',
      },
      facts: answer?.kind === 'frag-needed' && answer.mtu !== undefined ? answer : null,
      why: (facts) => ({
        en: `${facts.fromDevice} (${facts.from}) answered type ${facts.type}, code ${facts.code}, “fragmentation needed”, and put the next hop’s MTU, ${facts.mtu}, in the message. Host A can act on it: send packets of at most ${facts.mtu} bytes to this destination. That is how path MTU discovery (RFC 1191) learns the size.`,
        ja: `${facts.fromDevice}（${facts.from}）がタイプ ${facts.type}、コード ${facts.code}「fragmentation needed」で答え、次の区間の MTU ${facts.mtu} をメッセージに載せました。Host A はこれを使えます。この宛先へは ${facts.mtu} バイト以下で送ればよいのです。経路 MTU 探索（RFC 1191）は、こうして大きさを知ります。`,
      }),
    }),
  ];
}
