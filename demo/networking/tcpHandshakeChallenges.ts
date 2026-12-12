/**
 * Challenges for the TCP handshake lesson (REQ-449): goals reached by opening
 * and closing a connection and playing its segments, each checked against
 * what the simulation engine recorded — its traces and how far the learner
 * has played them — not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { TcpState } from '../../src/types/tcp';
import type { NetworkTopology } from '../../src/types/topology';
import { arpAsks, labelOf, simChallenge } from './simChallengeKit';

/** How fast "①②③" plays one segment, in ms per step. */
const PLAY_MS = 450;

/**
 * The lesson's buttons, called by the page and by the tests alike: start a
 * connection (from a clean engine), disconnect the open one, and play one
 * recorded segment from its start.
 */
export function tcpHandshakeLessonActions(
  engine: Pick<
    SimulationEngine,
    | 'clear'
    | 'clearTraces'
    | 'tcpConnect'
    | 'tcpDisconnect'
    | 'getTcpConnections'
    | 'getState'
    | 'selectTrace'
    | 'step'
    | 'play'
    | 'setState'
  >,
) {
  // Recording selects each message as it is made. Nothing stays selected
  // afterwards: a selected message is drawn travelling to its end, so the
  // exchange would be shown (and its outcome said) before the learner had
  // predicted or pressed anything (REQ-613). ①, ②, ③ show each one.
  const selectNothing = () => {
    const state = engine.getState();
    engine.setState({
      ...state,
      status: 'idle',
      currentTraceId: null,
      currentStep: -1,
      activeEdgeIds: [],
      activePathEdgeIds: [],
      selectedHop: null,
      selectedPacket: null,
    });
  };
  return {
    connect: async () => {
      engine.clear();
      await engine.tcpConnect('client-1', 'server-1', 12345, 80);
      selectNothing();
    },
    disconnect: async () => {
      const connection = engine.getTcpConnections()[0];
      if (!connection) return;
      engine.clearTraces();
      await engine.tcpDisconnect(connection.id);
      selectNothing();
    },
    // One press shows one whole segment travel. Stepping it by hand takes five
    // presses a segment, most of them the router's address lookup, and learners
    // gave up before the SYN-ACK ever moved.
    playSegment: (index: number) => {
      const trace = engine.getState().traces[index];
      if (!trace) return;
      engine.selectTrace(trace.packetId);
      // Playing before the first step, so the segment's first hop is never a
      // paused, settled step the goals would judge (REQ-470).
      engine.play(PLAY_MS);
      engine.step();
    },
  };
}

/** What the engine recorded, and the two ends' states as of the step on screen. */
export interface TcpHandshakeObservation {
  readonly traces: readonly PacketTrace[];
  readonly client: TcpState;
  readonly server: TcpState;
  /**
   * The step on screen is one the learner stopped on (REQ-470): a message is
   * selected, at least one of its steps is shown, and it is not playing. The
   * states a segment passes through while it plays, or while Start and
   * Disconnect record the exchange (each recorded message is selected at its
   * start as it is recorded), are not judged.
   */
  readonly settled: boolean;
  readonly labelOf: (nodeId: string) => string;
}

export function tcpHandshakeObservation(
  state: SimulationState,
  topology: NetworkTopology,
  ends: { readonly client: TcpState; readonly server: TcpState },
): TcpHandshakeObservation {
  return {
    traces: state.traces,
    client: ends.client,
    server: ends.server,
    settled:
      state.status !== 'running' &&
      state.currentStep >= 0 &&
      state.traces.some((trace) => trace.packetId === state.currentTraceId),
    labelOf: (nodeId) => labelOf(topology, nodeId),
  };
}

const delivered = (trace: PacketTrace | undefined) => trace?.status === 'delivered';

interface HalfOpen {
  readonly syn: PacketTrace;
}

/** The Server holds the connection from the SYN, and the Client still waits for its answer. */
function halfOpen(observation: TcpHandshakeObservation): HalfOpen | null {
  if (!observation.settled) return null;
  const syn = observation.traces.find((trace) => trace.label === 'TCP SYN');
  if (!syn || !delivered(syn)) return null;
  return observation.client === 'SYN_SENT' && observation.server === 'SYN_RECEIVED'
    ? { syn }
    : null;
}

interface ActiveClose {
  readonly firstFin: PacketTrace;
  readonly lastFin: PacketTrace;
  readonly messages: readonly string[];
}

/** The Client has acknowledged the Server's FIN after closing first. */
function clientWaits(observation: TcpHandshakeObservation): ActiveClose | null {
  if (!observation.settled || observation.client !== 'TIME_WAIT') return null;
  const fins = observation.traces.filter((trace) => trace.label === 'TCP FIN');
  const firstFin = fins[0];
  const lastFin = fins[fins.length - 1];
  if (!firstFin || !lastFin || firstFin === lastFin) return null;
  return {
    firstFin,
    lastFin,
    messages: observation.traces.map((trace) => (trace.label ?? '').replace(/^TCP /, '')),
  };
}

export function tcpHandshakeChallenges(observation: TcpHandshakeObservation): Challenge[] {
  const nameOf = observation.labelOf;
  return [
    simChallenge({
      id: 'half-open',
      goal: {
        en: 'Stop the handshake at the moment the Server already holds the connection but the Client is still waiting: Server SYN_RECEIVED, Client SYN_SENT.',
        ja: 'Server はもう接続を持っているのに Client はまだ待っている、という瞬間でハンドシェイクを止めてください。Server が SYN_RECEIVED、Client が SYN_SENT です。',
      },
      hint: {
        en: 'An end changes state only when a message reaches it. Which message has reached the Server but has not yet been answered back to the Client?',
        ja: '状態が変わるのは、通信が届いた側だけです。Server には届いたのに、Client にはまだ返事が届いていないのは、どの通信のあとでしょうか？',
      },
      placeholder: {
        en: 'The Server moves to SYN_RECEIVED when the SYN arrives; the Client stays SYN_SENT until the SYN-ACK reaches it.',
        ja: 'Server は SYN が届くと SYN_RECEIVED になります。Client は SYN-ACK が届くまで SYN_SENT のままです。',
      },
      facts: halfOpen(observation),
      // RFC 9293 §3.5 (Figure 6): LISTEN → SYN-RECEIVED on a SYN; the client leaves SYN-SENT
      // only on the SYN-ACK. RFC 4987 §2: a SYN flood fills the server with such entries.
      why: ({ syn }) => {
        const first = syn.hops[0];
        const asks = arpAsks(syn).length;
        const client = nameOf(syn.srcNodeId);
        const server = nameOf(syn.dstNodeId);
        const ports = `${first?.srcPort ?? ''} → ${first?.dstPort ?? ''}`;
        return {
          en: `The SYN (port ${ports}) reached ${server} in ${syn.hops.length} steps, ${asks} of them ARP questions on the way. ${server} now keeps an entry for this connection in SYN_RECEIVED, but its SYN-ACK has not reached ${client}, so ${client} is still SYN_SENT. Such a half-open entry costs the server memory before the client has proved anything: a SYN flood sends only SYNs to fill a server with them.`,
          ja: `SYN（ポート ${ports}）は ${syn.hops.length} ステップで ${server} に届きました。途中の ARP の質問が ${asks} 回含まれます。${server} はこの接続の記録を SYN_RECEIVED で持っていますが、SYN-ACK はまだ ${client} に届いていないので、${client} は SYN_SENT のままです。このような半開きの記録は、相手が何も証明しないうちからサーバーのメモリを使います。SYN フラッド攻撃は SYN だけを送り、サーバーをこの記録でいっぱいにします。`,
        };
      },
    }),
    simChallenge({
      id: 'time-wait',
      goal: {
        en: 'Close the connection so that the Client ends in TIME_WAIT.',
        ja: '接続を閉じて、Client が最後に TIME_WAIT になるようにしてください。',
      },
      hint: {
        en: 'Only the end that sends the first FIN waits at the end. After which message of the close does it start waiting?',
        ja: '最後に待つのは、先に FIN を送った側だけです。切断のどの通信が届いたところで待ち始めるでしょうか？',
      },
      placeholder: {
        en: 'The end that closes first waits in TIME_WAIT once the other end’s FIN reaches it.',
        ja: '先に閉じた側は、相手の FIN が届くと TIME_WAIT で待ちます。',
      },
      facts: clientWaits(observation),
      // RFC 9293 §3.6: the active closer enters TIME-WAIT on the peer's FIN and stays 2 × MSL,
      // so a lost last ACK can be answered when the FIN is sent again.
      why: ({ firstFin, lastFin, messages }) => {
        const closer = nameOf(firstFin.srcNodeId);
        const other = nameOf(lastFin.srcNodeId);
        const sequence = messages.join(' → ');
        return {
          en: `${closer} sent the first FIN, so it closed actively; the close took ${messages.length} messages: ${sequence}. When ${other}’s FIN reached ${closer}, ${closer} acknowledged it and entered TIME_WAIT: it waits twice the maximum segment lifetime, because if that last ACK is lost, ${other} sends its FIN again and only an end that is still waiting can answer it.`,
          ja: `先に FIN を送ったのは ${closer} なので、${closer} が能動的に閉じた側です。切断は ${sequence} の ${messages.length} 回でした。${other} の FIN が届くと、${closer} はそれに ACK を返して TIME_WAIT に入ります。待つ時間はセグメントの最大寿命の 2 倍です。最後の ACK が失われると ${other} が FIN を送り直すので、まだ待っている側でなければ答えられないからです。`,
        };
      },
    }),
  ];
}
