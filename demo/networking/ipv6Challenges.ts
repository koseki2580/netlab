/**
 * Challenges for the IPv6 dual-stack lesson (REQ-449): reached by what the
 * simulation engine did with the learner's last echo — the Neighbor
 * Solicitations on its trace, and who sent them — not by a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import { currentTrace, ndpAsks, simChallenge, solicitedTarget } from './simChallengeKit';

export { ndpAsks, solicitedTarget } from './simChallengeKit';

/** The addresses the echo can go to: the Server, and R1's two interfaces. */
export const IPV6_ECHO_TARGETS = ['2001:db8:2::20', '2001:db8:1::1', '2001:db8:2::1'] as const;
export type Ipv6EchoTarget = (typeof IPV6_ECHO_TARGETS)[number];

/** The lesson's send buttons, called by the page and by the tests alike. */
export function ipv6LessonActions(engine: Pick<SimulationEngine, 'ping' | 'clear'>) {
  return {
    /** "Send IPv6 Echo" to the address chosen: neither the traces nor the neighbour caches are cleared. */
    sendEcho: (target: Ipv6EchoTarget = '2001:db8:2::20') => engine.ping('client-1', target),
    /** "Forget the neighbour caches": every device starts over, as on a fresh network. */
    forget: () => engine.clear(),
  };
}

/** What the engine did with the learner's last echo. */
export interface Ipv6Observation {
  readonly trace: PacketTrace | null;
}

/** The engine's state as the lesson reads it: only the trace on screen, the last echo. */
export function ipv6Observation(state: SimulationState): Ipv6Observation {
  return { trace: currentTrace(state) };
}

/** One question the echo asked, with who answered and with which MAC. */
interface Answered {
  readonly askerId: string;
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
        askerId: ask.nodeId,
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

/** A delivered IPv6 echo whose only questions were asked by `askerId`, with what was asked. */
function onlyAskedBy(observation: Ipv6Observation, askerId: string) {
  const { trace } = observation;
  if (!trace || trace.status !== 'delivered' || trace.hops[0]?.protocol !== 'ICMPv6') return null;
  const asks = ndpAsks(trace);
  if (asks.length === 0 || asks.some((ask) => ask.nodeId !== askerId)) return null;
  const answered = answeredQuestions(trace);
  if (answered.length !== asks.length) return null;
  return { destination: trace.hops[0].dstIp, steps: trace.hops.length, answered };
}

const enQuestion = (a: Answered) =>
  `${a.asker} asked for ${a.target} at ${a.group} (MAC ${a.groupMac}) and ${a.answerer} answered ${a.mac}`;
const jaQuestion = (a: Answered) =>
  `${a.asker} が ${a.target} を ${a.group}（MAC ${a.groupMac}）あてに尋ね、${a.answerer} が ${a.mac} と答えました`;

export function ipv6Challenges(observation: Ipv6Observation): Challenge[] {
  return [
    simChallenge({
      id: 'router-only-asks',
      goal: {
        en: 'Get an echo to the Server (2001:db8:2::20) on which R1 is the only device to send a Neighbor Solicitation.',
        ja: 'Server（2001:db8:2::20）へ Echo を届けてください。ただし、その送信で Neighbor Solicitation を送るのは R1 だけにしてください。',
      },
      hint: {
        en: 'Each device keeps its own neighbour cache. How can the Client learn R1’s MAC while R1 still does not know the Server’s?',
        ja: '近隣キャッシュは機器ごとにあります。R1 がまだ Server の MAC を知らないうちに、Client だけが R1 の MAC を覚えるにはどうすればよいでしょうか？',
      },
      placeholder: {
        en: 'A device asks only for a neighbour it has no MAC for; what one device learned, the others do not know.',
        ja: '機器が尋ねるのは、MAC をまだ知らない隣の機器についてだけです。ある機器が覚えたことを、ほかの機器は知りません。',
      },
      facts: (() => {
        const facts = onlyAskedBy(observation, 'router-1');
        return facts?.destination === '2001:db8:2::20' ? facts : null;
      })(),
      why: ({ steps, answered }) => ({
        en: `This echo crossed in ${steps} steps, and the only question was R1’s: ${answered.map(enQuestion).join('; ')}. The Client did not ask for R1 because an earlier echo had left R1’s MAC in the Client’s neighbour cache (RFC 4861). R1’s own cache had no entry for the Server yet, so R1 still had to ask. Each device remembers only what it was told itself.`,
        ja: `この Echo は ${steps} ステップで届き、尋ねたのは R1 だけでした。${answered.map(jaQuestion).join('。')}。Client が R1 を尋ねなかったのは、前の Echo で R1 の MAC が Client の近隣キャッシュに残っていたからです（RFC 4861）。R1 のキャッシュにはまだ Server の記録がなかったので、R1 は尋ねるしかありませんでした。機器が覚えているのは、自分が受け取った答えだけです。`,
      }),
    }),
    simChallenge({
      id: 'client-only-asks',
      goal: {
        en: 'Get an echo answered with exactly one Neighbor Solicitation on the way — the Client’s.',
        ja: '途中の Neighbor Solicitation がちょうど 1 つ、それも Client が送ったものだけで、Echo の返事が届くようにしてください。',
      },
      hint: {
        en: 'R1 asks only when it must pass the echo on to a neighbour it does not know. Which destinations does R1 not pass on?',
        ja: 'R1 が尋ねるのは、まだ知らない隣の機器へ Echo を渡すときだけです。R1 が先へ渡さない宛先はどれでしょうか？',
      },
      placeholder: {
        en: 'Whoever sends a frame to a neighbour it has no MAC for asks first.',
        ja: 'MAC を知らない隣の機器へフレームを送る機器が、まず尋ねます。',
      },
      facts: (() => {
        const facts = onlyAskedBy(observation, 'client-1');
        // Only an echo to R1 itself can have the Client's question and no other.
        return facts && facts.answered.length === 1 && facts.destination !== '2001:db8:2::20'
          ? facts
          : null;
      })(),
      why: ({ destination, answered }) => {
        const [asked] = answered;
        if (!asked) return { en: '', ja: '' };
        const same = asked.target === destination;
        return {
          en: `The echo went to ${destination}, which is R1, so R1 answered it itself and passed nothing on: no question from R1. ${enQuestion(asked)}. ${same ? 'The Client asked for the destination itself, because it is on the Client’s own network.' : `The Client asked for ${asked.target}, not for ${destination}: ${destination} is on another network, so the Client sends to its router’s address on its own link, and only that needs a MAC.`}`,
          ja: `Echo の宛先 ${destination} は R1 自身なので、R1 がそのまま答え、先へは何も渡しませんでした。だから R1 は尋ねていません。${jaQuestion(asked)}。${same ? 'Client は宛先そのものを尋ねました。Client と同じネットワークにあるからです。' : `Client が尋ねたのは ${destination} ではなく ${asked.target} です。${destination} は別のネットワークにあるので、Client は自分のリンク上のルータのアドレスへ送ります。MAC が必要なのはそのアドレスだけです。`}`,
        };
      },
    }),
  ];
}
