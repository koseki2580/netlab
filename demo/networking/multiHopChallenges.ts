/**
 * Challenges for the multi-hop lesson (REQ-449): goals reached with a ping of
 * a chosen TTL, each checked against what the simulation engine did with it —
 * which router took the TTL to 0 and answered, or with what TTL the Server
 * received it.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

export const MULTI_HOP_CLIENT = 'client-1';
export const MULTI_HOP_SERVER_IP = '203.0.113.10';

export type MultiHopSend = 'ping' | 'traceroute';

/** The learner's last send: which button, and the trace it produced (the last probe's, for traceroute). */
export interface MultiHopSent {
  readonly kind: MultiHopSend;
  readonly traceId: string;
}

/**
 * The lesson's two buttons, called by the page and by the tests alike: a ping
 * from the Client to the Server with the TTL the learner picked, and the
 * traceroute (one probe per TTL, the last left on screen). Each reports what it
 * sent to `onSent` once its trace exists, so a challenge reads that trace and
 * never the previous send's, still on screen while the new one is on its way.
 */
export function multiHopLessonActions(
  engine: Pick<SimulationEngine, 'ping' | 'traceroute'>,
  onSent: (sent: MultiHopSent) => void = () => {},
) {
  return {
    ping: async (ttl: number) => {
      const trace = await engine.ping(MULTI_HOP_CLIENT, MULTI_HOP_SERVER_IP, { ttl });
      onSent({ kind: 'ping', traceId: trace.packetId });
      return trace;
    },
    traceroute: async () => {
      const traces = await engine.traceroute(MULTI_HOP_CLIENT, MULTI_HOP_SERVER_IP);
      const last = traces[traces.length - 1];
      if (last) onSent({ kind: 'traceroute', traceId: last.packetId });
      return traces;
    },
  };
}

/** What the engine did with the learner's last send, and which button sent it. */
export interface MultiHopObservation {
  /** The trace on screen, only when it is the one the last send produced. */
  readonly trace: PacketTrace | null;
  readonly lastSend: MultiHopSend | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function multiHopObservation(
  state: SimulationState,
  topology: NetworkTopology,
  lastSent: MultiHopSent | null,
): MultiHopObservation {
  const trace = currentTrace(state);
  const own = trace && lastSent && trace.packetId === lastSent.traceId ? trace : null;
  return { trace: own, lastSend: lastSent?.kind ?? null, topology };
}

const isRouter = (topology: NetworkTopology, nodeId: string) =>
  topology.nodes.find((node) => node.id === nodeId)?.data.role === 'router';

/** The ping's own hops (before any answer), and the routers that sent it on. */
function probeOf(trace: PacketTrace, topology: NetworkTopology) {
  const replyStart = trace.hops.findIndex((hop, at) => at > 0 && hop.event === 'create');
  const own = replyStart === -1 ? trace.hops : trace.hops.slice(0, replyStart);
  const forwardedBy = [
    ...new Set(
      own
        .filter((hop) => hop.event === 'forward' && isRouter(topology, hop.nodeId))
        .map((hop) => labelOf(topology, hop.nodeId)),
    ),
  ];
  return { own, reply: replyStart === -1 ? undefined : trace.hops[replyStart], forwardedBy };
}

/** A ping that the second router on the way took to TTL 0 and answered. */
function secondRouterAnswered(observation: MultiHopObservation) {
  const { trace, lastSend, topology } = observation;
  if (!trace || lastSend !== 'ping') return null;
  const { own, reply, forwardedBy } = probeOf(trace, topology);
  const drop = own.find((hop) => hop.event === 'drop' && hop.reason === 'ttl-exceeded');
  if (!drop || !reply || !isRouter(topology, drop.nodeId) || forwardedBy.length !== 1) return null;
  return {
    sentTtl: own[0]?.ttl ?? 0,
    forwardedBy: forwardedBy[0]!,
    router: drop.nodeLabel,
    arrivedTtl: drop.ttl,
    answerFrom: reply.srcIp,
  };
}

/** A ping the Server received with only TTL 1 left, and answered. */
function serverAtLastTtl(observation: MultiHopObservation) {
  const { trace, lastSend, topology } = observation;
  if (!trace || lastSend !== 'ping' || trace.status !== 'delivered') return null;
  const { own, reply, forwardedBy } = probeOf(trace, topology);
  const arrival = own.find((hop) => hop.event === 'deliver' && hop.nodeId === trace.dstNodeId);
  if (!arrival || !reply || arrival.ttl !== 1) return null;
  return {
    sentTtl: own[0]?.ttl ?? 0,
    forwardedBy,
    server: arrival.nodeLabel,
    lastRouter: forwardedBy[forwardedBy.length - 1] ?? '',
  };
}

export function multiHopChallenges(observation: MultiHopObservation): Challenge[] {
  return [
    simChallenge({
      id: 'second-router',
      goal: {
        en: 'With one ping, make the second router on the way answer “time exceeded”.',
        ja: 'ping 1 回で、途中の 2 台目のルータが「時間超過 (time exceeded)」と答えるようにしてください。',
      },
      hint: {
        en: 'Each router takes one off the TTL, and the router that takes it to 0 answers. How much TTL must the ping start with to reach 0 at the second one?',
        ja: 'ルータは TTL を 1 ずつ減らし、0 にしたルータが答えます。2 台目で 0 になるには、TTL をいくつで送ればよいでしょうか？',
      },
      placeholder: {
        en: 'The router at which the TTL reaches 0 drops the ping and answers from its own address.',
        ja: 'TTL が 0 になったルータは ping を捨て、自分のアドレスから答えます。',
      },
      facts: secondRouterAnswered(observation),
      why: (facts) => ({
        en: `The ping left the Client with TTL ${facts.sentTtl}. ${facts.forwardedBy} took one off and sent it on; it reached ${facts.router} with TTL ${facts.arrivedTtl}, and ${facts.router} would have taken it to 0, so it dropped it and answered “time exceeded” from ${facts.answerFrom}. traceroute does this for TTL 1, 2, 3… to name each router in turn.`,
        ja: `ping は TTL ${facts.sentTtl} で Client を出ました。${facts.forwardedBy} が 1 減らして先へ送り、${facts.router} には TTL ${facts.arrivedTtl} で届きました。${facts.router} で 0 になるので、${facts.router} は ping を捨て、${facts.answerFrom} から「時間超過」と答えています。traceroute はこれを TTL 1、2、3… と繰り返し、ルータを 1 台ずつ見つけます。`,
      }),
    }),
    simChallenge({
      id: 'smallest-ttl',
      goal: {
        en: 'With one ping, find the smallest TTL with which the Server itself answers.',
        ja: 'ping 1 回で、Server 自身が答える一番小さい TTL を見つけてください。',
      },
      hint: {
        en: 'A router may not send on a packet whose TTL would reach 0, but the destination may receive it with 1 left. How many routers stand in between?',
        ja: 'ルータは TTL が 0 になるパケットを先へ送れませんが、宛先は残り 1 で受け取れます。あいだにルータは何台あるでしょうか？',
      },
      placeholder: {
        en: 'The Server answers when the ping reaches it with TTL 1 or more left.',
        ja: 'ping が TTL を 1 以上残して届けば、Server が答えます。',
      },
      facts: serverAtLastTtl(observation),
      why: (facts) => ({
        en: `You sent TTL ${facts.sentTtl}. ${facts.forwardedBy.join(' and ')} each took one off, so the ${facts.server} received it with TTL 1 and answered with an echo reply. With TTL ${facts.sentTtl - 1}, ${facts.lastRouter} would have taken it to 0 and answered instead: the smallest TTL is one more than the number of routers on the way.`,
        ja: `TTL ${facts.sentTtl} で送りました。${facts.forwardedBy.join(' と ')} がそれぞれ 1 ずつ減らしたので、${facts.server} は TTL 1 で受け取り、エコー応答を返しました。TTL ${facts.sentTtl - 1} なら ${facts.lastRouter} で 0 になり、そちらが答えていました。一番小さい TTL は、途中のルータの台数より 1 大きい数です。`,
      }),
    }),
  ];
}
