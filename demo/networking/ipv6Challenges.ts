/**
 * Challenges for the IPv6 dual-stack lesson (REQ-449): reached by what the
 * simulation engine did with the learner's echoes — the Neighbor
 * Solicitations on its traces — not by a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import { currentTrace, ndpAsks, simChallenge, solicitedTarget } from './simChallengeKit';

export { ndpAsks, solicitedTarget } from './simChallengeKit';

/** The lesson's send button, called by the page and by the tests alike. */
export function ipv6LessonActions(engine: Pick<SimulationEngine, 'ping'>) {
  return {
    /** "Send IPv6 Echo": neither the traces nor the neighbour caches are cleared. */
    sendEcho: () => engine.ping('client-1', '2001:db8:2::20'),
  };
}

/** What the engine did: the trace on screen and every earlier one it kept. */
export interface Ipv6Observation {
  readonly trace: PacketTrace | null;
  readonly traces: readonly PacketTrace[];
}

/** The engine's state as the lesson reads it. */
export function ipv6Observation(state: SimulationState): Ipv6Observation {
  return { trace: currentTrace(state), traces: state.traces };
}

/** One question an earlier echo asked, with who answered and with which MAC. */
interface Answered {
  readonly asker: string;
  readonly target: string;
  readonly group: string;
  readonly groupMac: string;
  readonly answerer: string;
  readonly mac: string;
}

function answeredQuestions(trace: PacketTrace): Answered[] {
  return ndpAsks(trace).flatMap((ask) => {
    const target = solicitedTarget(ask);
    const advert = trace.hops.find(
      (hop) =>
        hop.event === 'ndp-advert' &&
        hop.step > ask.step &&
        hop.ndpFrame?.payload.payload.targetAddress === target,
    );
    const mac = advert?.ndpFrame?.payload.payload.options?.find(
      (option) => option.type === 2,
    )?.linkLayerAddress;
    if (!target || !advert || !mac || !ask.ndpFrame) return [];
    return [
      {
        asker: ask.nodeLabel,
        target,
        group: ask.ndpFrame.payload.dstIp,
        groupMac: ask.ndpFrame.dstMac,
        answerer: advert.nodeLabel,
        mac,
      },
    ];
  });
}

/** A delivered IPv6 echo that asked nothing, with the questions an earlier echo asked. */
function askedNothing(observation: Ipv6Observation) {
  const { trace, traces } = observation;
  if (!trace || trace.status !== 'delivered' || trace.hops[0]?.protocol !== 'ICMPv6') return null;
  if (ndpAsks(trace).length > 0) return null;
  const earlier = traces.find(
    (candidate) => candidate.packetId !== trace.packetId && ndpAsks(candidate).length > 0,
  );
  const answered = earlier ? answeredQuestions(earlier) : [];
  return answered.length > 0 ? { steps: trace.hops.length, answered } : null;
}

export function ipv6Challenges(observation: Ipv6Observation): Challenge[] {
  return [
    simChallenge({
      id: 'no-ndp',
      goal: {
        en: 'Get an IPv6 echo to the Server with no Neighbor Solicitation at all.',
        ja: 'Neighbor Solicitation を 1 つも送らずに、IPv6 の Echo を Server に届けてください。',
      },
      hint: {
        en: 'A device sends a Neighbor Solicitation only for a neighbour whose MAC it does not have yet. What does it keep after the Advertisement?',
        ja: '機器が Neighbor Solicitation を送るのは、まだ MAC を知らない隣の機器についてだけです。Advertisement を受け取ったあと、機器は何を覚えているでしょうか？',
      },
      placeholder: {
        en: 'A device that already has the neighbour’s MAC in its neighbour cache sends at once, without asking.',
        ja: '隣の機器の MAC を近隣キャッシュにもう持っている機器は、尋ねずにすぐ送ります。',
      },
      facts: askedNothing(observation),
      why: ({ steps, answered }) => {
        const en = answered
          .map(
            (a) =>
              `${a.asker} asked for ${a.target} at ${a.group} (MAC ${a.groupMac}) and ${a.answerer} answered ${a.mac}`,
          )
          .join('; ');
        const ja = answered
          .map(
            (a) =>
              `${a.asker} は ${a.target} を ${a.group}（MAC ${a.groupMac}）あてに尋ね、${a.answerer} が ${a.mac} と答えました`,
          )
          .join('。');
        return {
          en: `This echo crossed in ${steps} steps with no Neighbor Solicitation: each device still had the answer from an earlier echo — ${en}. Like ARP, NDP keeps answers in a neighbour cache (RFC 4861), so only the first echo asks. The Client asked for its router, not for the Server: the Server is on another network.`,
          ja: `この Echo は ${steps} ステップで届き、Neighbor Solicitation は 1 つもありません。どの機器も前の Echo で得た答えを持っていたからです。前の Echo では、${ja}。ARP と同じく、NDP は答えを近隣キャッシュに覚えておくので（RFC 4861）、尋ねるのは最初の Echo だけです。Client が尋ねたのは Server ではなくルータでした。Server は別のネットワークにいるからです。`,
        };
      },
    }),
  ];
}
