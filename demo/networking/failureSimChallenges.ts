/**
 * Challenges for the failure-injection lesson (REQ-449): goals reached by
 * cutting links and devices, each checked against what the simulation engine
 * did when it sent the Client's request again under the failures — the path,
 * the routes the routers chose, and where and why the packet ended.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  currentTrace,
  failoverHop,
  labelOf,
  packetEndsWith,
  packetPath,
  simChallenge,
} from './simChallengeKit';

/** The Client's HTTP request (a TCP SYN) to the Server, as the lesson sends it. */
function requestPacket(
  srcNodeId: string,
  dstNodeId: string,
  srcIp: string,
  dstIp: string,
): InFlightPacket {
  return {
    id: `pkt-${Date.now()}`,
    srcNodeId,
    dstNodeId,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: 12345,
          dstPort: 80,
          seq: 0,
          ack: 0,
          flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: 'GET / HTTP/1.1' },
        },
      },
    },
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/**
 * The lesson's one send, called by the page (when it opens) and by the tests
 * alike: the Client's request to the Server, sent by `sendPacket` (the page's,
 * which sends under the failure state). Each failure toggled afterwards sends
 * it again (`SimulationProvider autoRecompute`).
 */
export function failureLessonActions(
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<unknown>,
) {
  return {
    send: async () => {
      const client = topology.nodes.find((node) => node.data.role === 'client');
      const server = topology.nodes.find((node) => node.data.role === 'server');
      if (!client || !server) return;
      const srcIp = client.data.ip ?? '0.0.0.0';
      const dstIp = server.data.ip ?? '0.0.0.0';
      await sendPacket(requestPacket(client.id, server.id, srcIp, dstIp));
    },
  };
}

/** What the engine did with the request, under the failures on screen. */
export interface FailureObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function failureObservation(
  state: SimulationState,
  topology: NetworkTopology,
): FailureObservation {
  return { trace: currentTrace(state), topology };
}

const isRouter = (topology: NetworkTopology, nodeId: string) =>
  topology.nodes.find((node) => node.id === nodeId)?.data.role === 'router';

const routeText = (route: { destination: string; nextHop: string }) =>
  `${route.destination} via ${route.nextHop}`;

/** A delivered request that a router sent on by a fallback route. */
function rerouted(observation: FailureObservation) {
  const { trace, topology } = observation;
  if (!trace || !packetEndsWith(trace, 'deliver')) return null;
  const hop = failoverHop(trace);
  const decision = hop?.routingDecision;
  const primary = decision?.candidates.find((candidate) => candidate.selectedByLpm);
  if (!hop || !decision?.winner || !primary) return null;
  return {
    router: hop.nodeLabel,
    primary: routeText(primary),
    fallback: routeText(decision.winner),
    path: packetPath(trace, topology),
  };
}

/** A request that went round between routers until its TTL ran out. */
function looped(observation: FailureObservation) {
  const { trace, topology } = observation;
  if (!trace || !packetEndsWith(trace, 'drop', 'ttl-exceeded')) return null;
  // The routers the request passed more than once: the Client is not one of them.
  const visits = trace.hops
    .filter((hop) => hop.event === 'forward' && isRouter(topology, hop.nodeId))
    .map((hop) => hop.nodeLabel);
  const routers = [...new Set(visits)].filter(
    (label) => visits.filter((seen) => seen === label).length > 1,
  );
  if (routers.length < 2) return null;
  const drop = trace.hops.find((hop) => hop.event === 'drop');
  const forwards = visits.length;
  const hop = failoverHop(trace);
  return {
    routers,
    forwards,
    startTtl: trace.hops[0]?.ttl ?? 0,
    dropper: drop?.nodeLabel ?? '',
    fallbackAt: hop?.nodeLabel,
    fallback: hop?.routingDecision?.winner ? routeText(hop.routingDecision.winner) : undefined,
  };
}

/** A request a router dropped because it had no route it could use. */
function routerHadNoRoute(observation: FailureObservation) {
  const { trace, topology } = observation;
  if (!trace || !packetEndsWith(trace, 'drop', 'no-route')) return null;
  const at = trace.hops.findIndex((hop) => hop.event === 'drop');
  const drop = trace.hops[at];
  if (!drop || !isRouter(topology, drop.nodeId)) return null;
  const unusable = (drop.routingDecision?.candidates ?? [])
    .filter((candidate) => candidate.matched)
    .map(routeText);
  const answer = trace.hops
    .slice(at + 1)
    .find((hop) => hop.event === 'create' && hop.nodeId === drop.nodeId);
  const answered = trace.hops
    .slice(at + 1)
    .some((hop) => hop.event === 'deliver' && hop.nodeId === trace.srcNodeId);
  return {
    router: drop.nodeLabel,
    dstIp: drop.dstIp,
    unusable,
    answerFrom: answer && answered ? answer.srcIp : undefined,
    sender: labelOf(topology, trace.srcNodeId),
  };
}

export function failureSimChallenges(observation: FailureObservation): Challenge[] {
  return [
    simChallenge({
      id: 'reroute',
      goal: {
        en: 'Cut something on the way, and still get the request to the Server.',
        ja: '途中のどこかを切って、それでもリクエストを Server に届けてください。',
      },
      hint: {
        en: 'R-1 has two routes that match the Server’s address. When does it use the less specific one?',
        ja: 'R-1 には Server のアドレスに合う経路が 2 つあります。範囲の広いほうを使うのは、どんなときでしょうか？',
      },
      placeholder: {
        en: 'A router whose best route cannot be used falls back on another route that still matches.',
        ja: '一番よい経路が使えないルータは、宛先に合う別の経路に切り替えます。',
      },
      facts: rerouted(observation),
      why: (facts) => ({
        en: `${facts.router}’s best route, ${facts.primary}, could not be used, so it fell back on ${facts.fallback}. The request went ${facts.path.join(' → ')} and was delivered. A router uses the route with the longest matching prefix it can still use; with the /24 gone, the one left is ${facts.fallback}, which matches every address.`,
        ja: `${facts.router} の一番よい経路 ${facts.primary} が使えなかったので、${facts.router} は ${facts.fallback} に切り替えました。リクエストは ${facts.path.join(' → ')} と進み、届いています。ルータは、使える経路のうち宛先といちばん長く一致するものを選びます。範囲の狭い経路が使えなくなると、残った中でいちばん長く一致する ${facts.fallback} が選ばれます。`,
      }),
    }),
    simChallenge({
      id: 'loop',
      goal: {
        en: 'Make the request go round between two routers until its TTL runs out.',
        ja: 'リクエストが 2 台のルータのあいだを行き来し、TTL が尽きるまで回るようにしてください。',
      },
      hint: {
        en: 'A router that loses its own way to the Server falls back on its default route. Where does R-2’s default route point?',
        ja: '自分から Server への道をなくしたルータは、デフォルトルートに切り替えます。R-2 のデフォルトルートはどこを向いているでしょうか？',
      },
      placeholder: {
        en: 'Two routers that each send a packet to the other pass it back and forth; only the TTL stops it.',
        ja: '2 台のルータがおたがいに相手へ送ると、パケットは行き来を続けます。止めるのは TTL だけです。',
      },
      facts: looped(observation),
      why: (facts) => {
        const pair = facts.routers.join(' ⇄ ');
        const fallbackEn = facts.fallback
          ? ` ${facts.fallbackAt} had lost its way to the Server and fell back on ${facts.fallback}, which points back the way the packet came, while the other router still sent it forward.`
          : '';
        const fallbackJa = facts.fallback
          ? `${facts.fallbackAt} は Server への道をなくして ${facts.fallback} に切り替えましたが、この経路は来た方向へ戻ります。もう一方のルータは、変わらず前へ送りました。`
          : '';
        return {
          en: `The request went ${pair} and back, forwarded ${facts.forwards} times.${fallbackEn} Each router took one off the TTL, which started at ${facts.startTtl}, until ${facts.dropper} took it to 0 and dropped it as expired (ttl-exceeded). Without the TTL a loop would go on for ever.`,
          ja: `リクエストは ${pair} を行き来し、${facts.forwards} 回転送されました。${fallbackJa}ルータは転送のたびに TTL を 1 ずつ減らし、${facts.startTtl} から始まった TTL を ${facts.dropper} が 0 にし、期限切れとして捨てました（ttl-exceeded）。TTL がなければ、ループはいつまでも続きます。`,
        };
      },
    }),
    simChallenge({
      id: 'router-no-route',
      goal: {
        en: 'Make a router — not the Client — drop the request because it has no way on.',
        ja: 'Client ではなくルータが、先へ進む道がないためにリクエストを捨てるようにしてください。',
      },
      hint: {
        en: 'A router drops a packet for “no route” only when every route that matches it cannot be used. How many routes does R-1 have toward the Server?',
        ja: 'ルータが「経路なし」で捨てるのは、宛先に合う経路がどれも使えないときだけです。R-1 には Server へ向かう経路がいくつあるでしょうか？',
      },
      placeholder: {
        en: 'A router with no usable route drops the packet and tells the sender so.',
        ja: '使える経路がないルータは、パケットを捨てて送り主にそれを知らせます。',
      },
      facts: routerHadNoRoute(observation),
      why: (facts) => {
        const routes = facts.unusable.join(', ');
        const routesJa = facts.unusable.join('、');
        return {
          en: `${facts.router} had ${facts.unusable.length} routes that match ${facts.dstIp} — ${routes} — and none of them could be used, so it dropped the request for want of a route (no-route).${facts.answerFrom ? ` It told the ${facts.sender} with an ICMP message from ${facts.answerFrom}.` : ''} One route down is not enough: the router falls back on the next one that matches.`,
          ja: `${facts.router} には ${facts.dstIp} に合う経路が ${facts.unusable.length} つ（${routesJa}）ありましたが、どれも使えなかったので、行き先のないリクエストとして捨てました（no-route）。${facts.answerFrom ? `${facts.answerFrom} から ICMP で ${facts.sender} に知らせています。` : ''}経路が 1 つ使えなくなっただけでは、こうはなりません。ルータは宛先に合う次の経路に切り替えます。`,
        };
      },
    }),
  ];
}
