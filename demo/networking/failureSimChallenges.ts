/**
 * Challenges for the failure-injection lesson (REQ-449): goals reached by
 * cutting links and devices, each checked against what the simulation engine
 * did when it sent the Client's request again under the failures — the path,
 * the routes the routers chose, and where and why the packet ended.
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { packetEnd } from '../../src/types/simulation';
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

/** What becomes of the Client's next request, with the network as it is now (REQ-693)? */
export const FAILURE_OPTIONS = [
  { id: 'via-r2', label: { en: 'It arrives by way of R-2', ja: 'R-2 を通って届く' } },
  { id: 'via-r3', label: { en: 'It arrives by way of R-3', ja: 'R-3 を通って届く' } },
  { id: 'dropped', label: { en: 'It is dropped on the way', ja: '途中で捨てられる' } },
  {
    id: 'loop',
    label: { en: 'It goes round until its TTL runs out', ja: 'TTL が尽きるまで回り続ける' },
  },
] as const;

export function failureAnswer({ trace }: FailureObservation): string | undefined {
  if (!trace) return undefined;
  if (packetEndsWith(trace, 'drop', 'ttl-exceeded')) return 'loop';
  if (!packetEndsWith(trace, 'deliver')) return 'dropped';
  return trace.hops.some((hop) => hop.event === 'forward' && hop.nodeId === 'router-3')
    ? 'via-r3'
    : 'via-r2';
}

/** Where the request went and why, from the routes and the drop the trace recorded. */
export function failureWhy(observation: FailureObservation): Bilingual | undefined {
  const { trace, topology } = observation;
  const end = trace && packetEnd(trace);
  if (!trace || !end) return undefined;
  const choice = trace.hops.find((hop) => hop.nodeId === 'router-1' && hop.routingDecision)
    ?.routingDecision?.winner;
  const route = choice ? `${choice.destination} → ${choice.nextHop}` : null;
  if (end.event === 'deliver') {
    const path = packetPath(trace, topology).join(' → ');
    const fallback = failoverHop(trace) !== undefined;
    return fallback
      ? {
          en: `It went ${path}. R-1’s longer match, the /24 by way of R-2, could not be used, so it took the other route that matches: ${route}.`,
          ja: `${path} と進みました。R-1 がふだん使う、より長く一致する /24 の経路（R-2 経由）は使えなかったので、宛先に合うもう 1 つの経路 ${route} を使いました。`,
        }
      : {
          en: `It went ${path}. Two of R-1’s routes match the Server’s address, and it used the longer match, ${route}; the way by R-3 is the 0.0.0.0/0 it keeps in reserve.`,
          ja: `${path} と進みました。Server のアドレスに合う経路は R-1 に 2 つあり、より長く一致する ${route} を使いました。R-3 経由の 0.0.0.0/0 は控えです。`,
        };
  }
  if (end.reason === 'ttl-exceeded') {
    return {
      en: `Two routers each sent it to the other until the TTL reached 0 at ${end.nodeLabel}, which dropped it. Each followed its own route table; neither could see the loop.`,
      ja: `2 台のルータがおたがいに相手へ送り続け、${end.nodeLabel} で TTL が 0 になって捨てられました。どちらも自分の経路表に従っただけで、ループには気づけません。`,
    };
  }
  const staticRoute = (router: string) => ({
    en: ` R-1 kept its best route all the same: the link to ${router} still counts as up here, as it does when a switch stands in between. A static route does not notice that the router behind it has died; cut the link instead and R-1 changes its route.`,
    ja: `それでも R-1 は一番よい経路を使い続けました。この図では ${router} へのリンクは生きたままです（あいだにスイッチがあるときと同じです）。静的ルートは、その先のルータが止まったことに気づけません。かわりにリンクを切ると、R-1 は経路を変えます。`,
  });
  if (end.reason === 'node-down' && isRouter(topology, end.nodeId)) {
    // Only an address learned before the router went off is used without asking (REQ-742).
    const rest = staticRoute(end.nodeLabel);
    return {
      en: `It was lost at ${end.nodeLabel}, which is off. R-1 still had ${end.nodeLabel}’s MAC address from an earlier request, so it sent the frame without asking by ARP.${rest.en}`,
      ja: `止まっている ${end.nodeLabel} で失われました。R-1 は前のリクエストで覚えた ${end.nodeLabel} の MAC アドレスをまだ持っていたので、ARP で尋ねずにフレームを送りました。${rest.ja}`,
    };
  }
  if (end.reason === 'arp-no-reply') {
    const asked = [...trace.hops]
      .reverse()
      .find((hop) => hop.event === 'arp-request' && hop.nodeId === end.nodeId)?.arpFrame
      ?.payload.targetIp;
    const owner = topology.nodes.find(
      (node) =>
        node.data.ip === asked ||
        (node.data.interfaces ?? []).some((iface) => iface.ipAddress === asked),
    );
    if (asked && owner) {
      const name = owner.data.label;
      const at = trace.hops.indexOf(end);
      const told =
        isRouter(topology, end.nodeId) &&
        trace.hops
          .slice(at + 1)
          .some((hop) => hop.event === 'deliver' && hop.nodeId === trace.srcNodeId);
      const head = {
        en: `${end.nodeLabel} asked by ARP for ${asked} (${name}), and nobody answered: ${name} is off, and a device that is off answers nothing.`,
        ja: `${end.nodeLabel} は ARP で ${asked}（${name}）を尋ねましたが、だれも答えませんでした。${name} は止まっていて、止まった機器は何も答えません。`,
      };
      const tail = !isRouter(topology, end.nodeId)
        ? {
            en: ` Without ${name}’s MAC address the Client could not build the frame, so the request never left the Client (arp-no-reply).`,
            ja: `${name} の MAC アドレスがわからないとフレームを作れないので、リクエストは Client から出ませんでした（arp-no-reply）。`,
          }
        : {
            en: ` So ${end.nodeLabel} dropped the request (arp-no-reply)${told ? ' and told the Client by ICMP: host unreachable' : ''}.`,
            ja: `そのため ${end.nodeLabel} はリクエストを捨て（arp-no-reply）${told ? '、ICMP で Client に「ホストに届かない」（host unreachable）と知らせました' : 'ました'}。`,
          };
      const why =
        owner.id === trace.dstNodeId
          ? {
              en: ' No route can help when an end of the conversation is down.',
              ja: '通信の端の機器が止まっていると、経路を変えても届きません。',
            }
          : isRouter(topology, owner.id)
            ? staticRoute(name)
            : { en: '', ja: '' };
      return {
        en: `${head.en}${tail.en}${why.en}`,
        ja: `${head.ja}${tail.ja}${why.ja}`,
      };
    }
  }
  if (end.reason === 'node-down') {
    return {
      en: `${end.nodeLabel} is off, so the request ended there. No route can help when an end of the conversation is down.`,
      ja: `${end.nodeLabel} が止まっているので、リクエストはそこで終わりました。通信の端の機器が止まっていると、経路を変えても届きません。`,
    };
  }
  return {
    en: `${end.nodeLabel} dropped it${end.reason ? ` (${end.reason})` : ''}: it had no working way on toward the Server.`,
    ja: `${end.nodeLabel} が捨てました${end.reason ? `（${end.reason}）` : ''}。Server へ向かう使える道がなかったからです。`,
  };
}
