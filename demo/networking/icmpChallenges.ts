/**
 * Challenges for the ICMP lesson (REQ-449): goals reached by the learner’s own
 * send (destination, TTL, size), each checked against what the simulation engine did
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

/** The learner's own send (REQ-449): where to, with which TTL, and whether 1,500 bytes with DF set. */
export interface IcmpOwnSend {
  readonly dstIp: string;
  readonly ttl: number;
  readonly big: boolean;
}

/** The destinations the own-send control offers. */
export const ICMP_OWN_DESTINATIONS = [ICMP_TARGET_IP, ICMP_UNROUTED_IP, ICMP_ABSENT_IP] as const;
/** The TTLs the own-send control offers. */
export const ICMP_OWN_TTLS = [1, 2, 3, 64] as const;

let ownSequence = 0;

/**
 * The lesson's send buttons, called by the page and by the tests alike: the
 * send of one situation, and the learner's own send. Each returns the trace
 * the page reads the answer from.
 */
export function icmpLessonActions(
  engine: Pick<SimulationEngine, 'ping' | 'send' | 'getState'>,
  topology: NetworkTopology,
) {
  const sendBig = async (dstIp: string, ttl: number): Promise<PacketTrace | null> => {
    // 1,472 bytes of data + 8 of ICMP header + 20 of IP header = 1,500, with DF set.
    const base = buildEchoPacket(topology, true, 1472);
    if (!base || base.frame.payload.layer !== 'L3') return null;
    ownSequence += 1;
    const owner = topology.nodes.find((node) => node.data.ip === dstIp)?.id ?? dstIp;
    const packet = {
      ...base,
      id: `${base.id}-${ownSequence}`,
      dstNodeId: owner,
      frame: { ...base.frame, payload: { ...base.frame.payload, dstIp, ttl } },
    };
    await engine.send(packet);
    return engine.getState().traces.find((candidate) => candidate.packetId === packet.id) ?? null;
  };
  return {
    send: async (caseId: IcmpCaseId): Promise<PacketTrace | null> => {
      if (caseId === 'echo') return engine.ping(ICMP_SENDER, ICMP_TARGET_IP);
      if (caseId === 'ttl') return engine.ping(ICMP_SENDER, ICMP_TARGET_IP, { ttl: 1 });
      if (caseId === 'no-route') return engine.ping(ICMP_SENDER, ICMP_UNROUTED_IP);
      if (caseId === 'no-host') return engine.ping(ICMP_SENDER, ICMP_ABSENT_IP);
      return sendBig(ICMP_TARGET_IP, 64);
    },
    /** The learner's own send: the trace it returns is the only one the challenges read. */
    sendOwn: async (own: IcmpOwnSend): Promise<PacketTrace | null> =>
      own.big ? sendBig(own.dstIp, own.ttl) : engine.ping(ICMP_SENDER, own.dstIp, { ttl: own.ttl }),
  };
}

/** What the engine did with the learner's last own send, or null when that is not what is on screen. */
export interface IcmpObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

/**
 * The engine's state as the lesson reads it: only the trace of the learner's
 * own send counts, and only while it is the trace on screen — a situation
 * replayed after it is the page's send, not the learner's (TC-3060).
 */
export function icmpObservation(
  state: SimulationState,
  topology: NetworkTopology,
  ownSendId: string | null,
): IcmpObservation {
  const trace = currentTrace(state);
  return {
    trace: trace && ownSendId !== null && trace.packetId === ownSendId ? trace : null,
    topology,
  };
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
    /** The TTL Host A sent the packet with. */
    sentTtl: trace.hops[0]?.ttl ?? 0,
    passedBy: routers.filter((id) => id !== answerer).map((id) => labelOf(topology, id)),
  };
}

const UNREACHABLE_WORDS = {
  'net-unreachable': { en: 'network unreachable', ja: 'ネットワーク到達不能' },
  'host-unreachable': { en: 'host unreachable', ja: 'ホスト到達不能' },
} as const;

export function icmpChallenges(observation: IcmpObservation): Challenge[] {
  const answer = errorAnswer(observation);
  return [
    simChallenge({
      id: 'second-router',
      goal: {
        en: 'With your own send, make R2 — the second router — answer Host A with Time Exceeded.',
        ja: '自分の送信で、2 台目のルータ R2 から Host A へ Time Exceeded（時間超過）が返ってくるようにしてください。',
      },
      hint: {
        en: 'Each router takes 1 off the TTL before passing the packet on. At which router does your TTL run out?',
        ja: 'ルータは、パケットを先へ渡す前に TTL を 1 減らします。あなたの TTL はどのルータで尽きるでしょうか？',
      },
      placeholder: {
        en: 'The router where the TTL would reach 0 drops the packet and answers.',
        ja: 'TTL が 0 になるはずのルータが、パケットを捨てて答えます。',
      },
      facts:
        answer && answer.kind === 'time-exceeded' && answer.passedBy.length > 0 ? answer : null,
      why: (facts) => {
        const passed = facts.passedBy.join('、');
        return {
          en: `You sent with TTL ${facts.sentTtl}. ${facts.passedBy.join(', ')} took 1 off and passed it on; at ${facts.fromDevice} it would have reached 0, so ${facts.fromDevice} dropped it and answered from ${facts.from} with Time Exceeded (type ${facts.type}, code ${facts.code}). TTL n draws an answer from the n-th router — traceroute raises the TTL one at a time to list every router on the way.`,
          ja: `TTL ${facts.sentTtl} で送りました。${passed} は TTL を 1 減らして先へ渡し、${facts.fromDevice} で 0 になるところだったので、${facts.fromDevice} がパケットを捨て、${facts.from} から Time Exceeded（時間超過、タイプ ${facts.type}、コード ${facts.code}）を返しました。TTL を n にすると n 台目のルータが答えます。traceroute は TTL を 1 つずつ増やして、途中のルータを順に調べます。`,
        };
      },
    }),
    simChallenge({
      id: 'farther-router',
      goal: {
        en: 'With your own send, get R2 to tell Host A that the destination cannot be reached — not that the TTL ran out.',
        ja: '自分の送信で、「宛先に届けられない」という知らせを R2 から Host A へ返させてください。TTL が尽きたという知らせではいけません。',
      },
      hint: {
        en: 'R2 can only judge the destination if the packet gets to R2 with TTL left. Which addresses can R2 not deliver to?',
        ja: 'R2 が宛先を判断できるのは、TTL が残ったままパケットが R2 に着いたときだけです。R2 が届けられないアドレスはどれでしょうか？',
      },
      placeholder: {
        en: 'The router where the packet cannot go on answers, wherever it is on the path.',
        ja: '答えるのは、パケットが先へ進めなかったルータです。経路のどこにあっても同じです。',
      },
      facts:
        answer &&
        (answer.kind === 'net-unreachable' || answer.kind === 'host-unreachable') &&
        answer.passedBy.length > 0
          ? { ...answer, words: UNREACHABLE_WORDS[answer.kind] }
          : null,
      why: (facts) => {
        const passed = facts.passedBy.join('、');
        return {
          en: `${facts.fromDevice} answered from ${facts.from} with Destination Unreachable, ${facts.words.en} (type ${facts.type}, code ${facts.code}). Your TTL ${facts.sentTtl} lasted past ${facts.passedBy.join(', ')}, which passed the packet on — it could — so it had nothing to report. An ICMP error comes from the router where the packet could not go on, and Host A learns from the address which router that was.`,
          ja: `${facts.fromDevice} が ${facts.from} から Destination Unreachable（${facts.words.ja}、タイプ ${facts.type}、コード ${facts.code}）で答えました。TTL ${facts.sentTtl} は ${passed} を越えても残っていて、${passed} はパケットを先へ渡せたので、知らせることがありませんでした。ICMP のエラーは、パケットが先へ進めなかったルータから届きます。Host A はそのアドレスで、どのルータだったかを知ります。`,
        };
      },
    }),
    simChallenge({
      id: 'carries-number',
      goal: {
        en: 'With your own send, get an ICMP error that tells Host A a number to use on its next packet.',
        ja: '自分の送信で、次のパケットで使う数を Host A に教える ICMP のエラーが返ってくるようにしてください。',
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
        ja: `${facts.fromDevice}（${facts.from}）がタイプ ${facts.type}、コード ${facts.code}（断片化が必要）で答え、次の区間の MTU ${facts.mtu} をメッセージに載せました。Host A はこれを使えます。この宛先へは ${facts.mtu} バイト以下で送ればよいのです。経路 MTU 探索（RFC 1191）は、こうして大きさを知ります。`,
      }),
    }),
  ];
}
