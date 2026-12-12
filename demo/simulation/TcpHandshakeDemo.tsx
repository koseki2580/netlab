import { useEffect, useState, type CSSProperties, type HTMLAttributes } from 'react';
import { useT } from '../localeContext';
import DemoShell from '../DemoShell';
import { handshakeNumbers } from '../components/stateAtStep';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import { useViewport } from '../../src/utils/useViewport';
import { PacketStructureViewer } from '../../src/components/simulation/PacketStructureViewer';
import { StepControls } from '../../src/components/simulation/StepControls';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { tcpHandshake } from '../../src/scenarios';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { TcpSegment } from '../../src/types/packets';
import type { PacketTrace, SimulationStatus } from '../../src/types/simulation';
import type { TcpState } from '../../src/types/tcp';
import { readDemoEmbedParams } from '../embedParams';
import { LessonChallenges } from '../components/LessonChallenges';
import { useNetlabContext } from '../../src/components/NetlabContext';
import {
  tcpHandshakeChallenges,
  tcpHandshakeLessonActions,
  tcpHandshakeObservation,
} from '../networking/tcpHandshakeChallenges';

const TOPOLOGY = tcpHandshake.topology;

/** What the ARP rows are, and that only the first segment asks. */
export const tcpArpNote = {
  en: 'The ARP rows are a device finding the number (MAC address) of the machine to hand to. Only the first message (the SYN) asks; the answer is remembered, so the SYN-ACK and the ACK are sent without asking.',
  ja: '途中の ARP の行は、機器が渡す相手の番号（MAC アドレス）を調べているところです。尋ねるのは最初の SYN のときだけです。答えを覚えているので、SYN-ACK と ACK は尋ねずに送ります。',
} as const;

/**
 * The same note for the close (REQ-472): "Disconnect" clears the recording,
 * and the engine's remembered ARP answers with it, so the first FIN asks again.
 */
export const tcpTeardownArpNote = {
  en: 'The ARP rows are a device finding the number (MAC address) of the machine to hand to. Disconnect starts a fresh recording, and this simulator forgets the remembered answers with it, so the first FIN asks again on both links; the ACK, FIN and ACK after it do not. A real device would usually still remember them.',
  ja: '途中の ARP の行は、機器が渡す相手の番号（MAC アドレス）を調べているところです。「切断する」で記録をやり直すとき、このシミュレーターは覚えていた答えも忘れるので、最初の FIN で両方の区間をもう一度尋ねます。そのあとの ACK・FIN・ACK は尋ねません。実際の機器なら、たいていまだ覚えています。',
} as const;

export const TCP_HANDSHAKE_DEMO_TOPOLOGY = TOPOLOGY;

/**
 * The client and server states as of the step the learner is on.
 *
 * Traces before the current one have fully happened; traces after it have not
 * happened yet. Within the current trace a segment counts as sent once its
 * first hop is revealed, and as received only once its DELIVER hop is — so
 * stepping through the ARP hops of the SYN does not yet change the server.
 * A trace that has played through (status `done`) counts in full, and so does
 * one shown whole without stepping once its marker has come to rest
 * (`shownWholeAtRest`, REQ-613). With the exchange recorded but no message
 * selected, nothing has happened yet.
 */
export function deriveNodeStates(
  traces: PacketTrace[],
  currentTraceId: string | null,
  currentStep: number,
  status: SimulationStatus,
  hasActiveConnection: boolean,
  shownWholeAtRest = false,
): { client: TcpState; server: TcpState } {
  if (traces.length === 0) {
    return hasActiveConnection
      ? { client: 'ESTABLISHED', server: 'ESTABLISHED' }
      : { client: 'CLOSED', server: 'LISTEN' };
  }

  // A teardown is recorded on its own (the handshake traces are cleared first),
  // so it starts from an open connection.
  const states: { client: TcpState; server: TcpState } =
    traces[0]?.label === 'TCP FIN'
      ? { client: 'ESTABLISHED', server: 'ESTABLISHED' }
      : { client: 'CLOSED', server: 'LISTEN' };

  const currentIndex = currentTraceId ? traces.findIndex((t) => t.packetId === currentTraceId) : -1;
  const wholeCurrent = status === 'done' || (currentStep < 0 && shownWholeAtRest);

  traces.slice(0, currentIndex + 1).forEach((trace, index) => {
    const revealedUpTo =
      index < currentIndex || wholeCurrent ? Number.POSITIVE_INFINITY : currentStep;
    if (revealedUpTo < 0) return;
    const deliverIndex = trace.hops.findIndex((hop) => hop.event === 'deliver');
    const delivered = deliverIndex >= 0 && revealedUpTo >= deliverIndex;

    switch (trace.label) {
      case 'TCP SYN':
        states.client = 'SYN_SENT';
        if (delivered) states.server = 'SYN_RECEIVED';
        break;
      case 'TCP SYN-ACK':
        // RFC 9293: the client is ESTABLISHED as soon as the SYN-ACK arrives;
        // the server waits for the final ACK.
        if (delivered) states.client = 'ESTABLISHED';
        break;
      case 'TCP ACK':
        if (!delivered) break;
        if (states.server === 'SYN_RECEIVED') {
          states.server = 'ESTABLISHED';
        } else if (states.client === 'FIN_WAIT_1') {
          states.client = 'FIN_WAIT_2';
        } else if (states.server === 'LAST_ACK') {
          states.server = 'CLOSED';
        }
        break;
      case 'TCP FIN':
        if (trace.srcNodeId === 'client-1') {
          states.client = 'FIN_WAIT_1';
          if (delivered) states.server = 'CLOSE_WAIT';
        } else {
          states.server = 'LAST_ACK';
          if (delivered) states.client = 'TIME_WAIT';
        }
        break;
      default:
        break;
    }
  });

  return states;
}

/**
 * The sequence and acknowledgment numbers each handshake segment carries
 * (RFC 9293 §3.4), read back from the connection the engine opened: the SYN
 * takes x, the SYN-ACK y and acknowledges x+1, the ACK takes x+1 and
 * acknowledges y+1 (a SYN uses up one sequence number).
 */
export function handshakeSegmentNumbers(connection: { localSeq: number; remoteSeq: number }) {
  const { synSeq, localSeq, synAckSeq, remoteSeq } = handshakeNumbers(connection);
  return {
    syn: { seq: synSeq },
    'syn-ack': { seq: synAckSeq, ack: localSeq },
    ack: { seq: localSeq, ack: remoteSeq },
  };
}

/** The three handshake segments, in the order they are sent. */
export type HandshakeSegment = 'syn' | 'syn-ack' | 'ack';

const HANDSHAKE_LABELS: Readonly<Record<string, HandshakeSegment>> = {
  'TCP SYN': 'syn',
  'TCP SYN-ACK': 'syn-ack',
  'TCP ACK': 'ack',
};

/**
 * Which handshake segment is being shown, and so which telephone phrase is
 * being "said" on the diagram — or null when nothing has been sent yet, or
 * the recorded exchange is a teardown (whose ACKs are not "right, let us talk").
 */
export function shownHandshakeSegment(
  traces: PacketTrace[],
  currentTraceId: string | null,
  currentStep: number,
  status: SimulationStatus,
): HandshakeSegment | null {
  if (traces[0]?.label !== 'TCP SYN') return null;
  const trace = traces.find((candidate) => candidate.packetId === currentTraceId);
  if (!trace) return null;
  if (currentStep < 0 && status !== 'done') return null;
  return HANDSHAKE_LABELS[trace.label ?? ''] ?? null;
}

/** The four close segments, in the order they are sent: the Client closes first. */
export type TeardownSegment = 'fin' | 'fin-ack' | 'server-fin' | 'last-ack';

const TEARDOWN_ORDER: readonly TeardownSegment[] = ['fin', 'fin-ack', 'server-fin', 'last-ack'];

/**
 * Which close segment is being shown (REQ-471) — or null when nothing has been
 * stepped yet, or the recorded exchange is the handshake.
 */
export function shownTeardownSegment(
  traces: PacketTrace[],
  currentTraceId: string | null,
  currentStep: number,
  status: SimulationStatus,
): TeardownSegment | null {
  if (traces[0]?.label !== 'TCP FIN') return null;
  const index = traces.findIndex((candidate) => candidate.packetId === currentTraceId);
  if (index < 0) return null;
  if (currentStep < 0 && status !== 'done') return null;
  return TEARDOWN_ORDER[index] ?? null;
}

type ExchangeSegment = HandshakeSegment | TeardownSegment;

function formatFlags(segment: TcpSegment): string {
  return (
    Object.entries(segment.flags)
      .filter(([, enabled]) => enabled)
      .map(([flag]) => flag.toUpperCase())
      .join(', ') || 'NONE'
  );
}

function readSelectedSegment(
  selectedPacket: ReturnType<typeof useSimulation>['state']['selectedPacket'],
) {
  if (!selectedPacket) {
    return null;
  }

  const transport = selectedPacket.frame.payload.payload;
  if (!('seq' in transport)) {
    return null;
  }

  return {
    src: `${selectedPacket.frame.payload.srcIp}:${transport.srcPort}`,
    dst: `${selectedPacket.frame.payload.dstIp}:${transport.dstPort}`,
    seq: transport.seq,
    ack: transport.ack,
    flags: formatFlags(transport),
    window: transport.windowSize ?? 65535,
    options: transport.options ?? null,
  };
}

/** A badge over the end it speaks for: the diagram is framed as if it were not there. */
function DeviceLabelNote(props: HTMLAttributes<HTMLDivElement>) {
  return <LessonNote labelsDevice {...props} />;
}

function stateAccent(state: TcpState): string {
  if (state === 'ESTABLISHED') return 'var(--netlab-accent-green)';
  if (state === 'TIME_WAIT') return 'var(--netlab-accent-orange)';
  if (state === 'CLOSED') return 'var(--netlab-text-secondary)';
  return 'var(--netlab-accent-cyan)';
}

function useStateMeaning(): (state: TcpState) => string {
  const t = useT();
  return (state) => {
    switch (state) {
      case 'CLOSED':
        return t('no connection', '接続なし');
      case 'LISTEN':
        return t('waiting for a "hello" (SYN)', '相手の「もしもし」（SYN）を待っている');
      case 'SYN_SENT':
        return t(
          'said "hello" (SYN), waiting for the reply',
          '「もしもし」（SYN）を送り、返事を待っている',
        );
      case 'SYN_RECEIVED':
        return t(
          'heard the "hello", waiting for the last reply (ACK)',
          '「もしもし」を受け取り、最後の返事（ACK）を待っている',
        );
      case 'ESTABLISHED':
        return t('connected: data can flow', '接続完了：データを送れる');
      case 'FIN_WAIT_1':
        return t('sent a FIN, waiting for its ACK', 'FIN を送り、その ACK を待っている');
      case 'FIN_WAIT_2':
        return t(
          'FIN acknowledged, waiting for the other FIN',
          'FIN が届いた。相手の FIN を待っている',
        );
      case 'CLOSE_WAIT':
        return t('the other side closed; about to close too', '相手が切断した。こちらも切断する');
      case 'LAST_ACK':
        return t('sent its FIN, waiting for the last ACK', 'FIN を送り、最後の ACK を待っている');
      case 'TIME_WAIT':
        return t(
          'closed; waits a moment for stray packets',
          '切断済み。遅れて届くパケットに備えて少し待つ',
        );
      default:
        return '';
    }
  };
}

/** The telephone phrase each segment of the handshake and of the close stands for. */
function useSegmentPhrase(): (segment: ExchangeSegment) => string {
  const t = useT();
  return (segment) => {
    switch (segment) {
      case 'syn':
        return t('"Hello?"', '「もしもし」');
      case 'syn-ack':
        return t('"Yes, I hear you"', '「はい、聞こえます」');
      case 'ack':
        return t('"Right, let us talk"', '「では話します」');
      case 'fin':
        return t('"I have nothing more to send"', '「もう送るものはありません」');
      case 'fin-ack':
        return t('"OK, got that"', '「わかりました」');
      case 'server-fin':
        return t('"I\'m finished too"', '「こちらも終わります」');
      default:
        return t('"OK, goodbye"', '「では、さようなら」');
    }
  };
}

const SEGMENT_NAME: Readonly<Record<ExchangeSegment, string>> = {
  syn: 'SYN',
  'syn-ack': 'SYN-ACK',
  ack: 'ACK',
  fin: 'FIN',
  'fin-ack': 'ACK',
  'server-fin': 'FIN',
  'last-ack': 'ACK',
};

/** Who says each segment. */
const SEGMENT_SPEAKER: Readonly<Record<ExchangeSegment, 'client' | 'server'>> = {
  syn: 'client',
  'syn-ack': 'server',
  ack: 'client',
  fin: 'client',
  'fin-ack': 'server',
  'server-fin': 'server',
  'last-ack': 'client',
};

const HANDSHAKE_ORDER: readonly HandshakeSegment[] = ['syn', 'syn-ack', 'ack'];
const CIRCLED = ['①', '②', '③', '④'];

function StateBadge({
  label,
  state,
  place,
  testId,
}: {
  label: string;
  state: TcpState;
  place: CSSProperties;
  testId: string;
}) {
  const accent = stateAccent(state);
  const meaning = useStateMeaning();
  // On a narrow screen the badge stays on the diagram, over the end it speaks
  // for, as on a wide one: read in the text below, both were off screen while
  // the buttons that change them were being pressed.
  const { isNarrow } = useViewport();
  const Box = isNarrow ? 'div' : DeviceLabelNote;

  return (
    <Box
      data-testid={testId}
      style={{
        position: 'absolute',
        ...place,
        padding: '8px 10px',
        borderRadius: 10,
        border: `1px solid ${accent}55`,
        // The panel's own colour rather than a fixed near-black: the text on
        // it is themed, so a dark box left it unreadable on a light page.
        background: 'color-mix(in srgb, var(--netlab-bg-panel) 92%, transparent)',
        color: 'var(--netlab-text-primary)',
        fontSize: 12,
        lineHeight: 1.4,
        boxShadow: '0 8px 24px color-mix(in srgb, var(--netlab-bg-primary) 35%, transparent)',
        pointerEvents: 'none',
        minWidth: 124,
        maxWidth: isNarrow ? '46%' : 220,
        ...(isNarrow ? { zIndex: 20, padding: '6px 8px', lineHeight: 1.3 } : {}),
      }}
    >
      <div style={{ color: 'var(--netlab-text-secondary)', marginBottom: 4 }}>{label}</div>
      <div
        data-testid={`${testId}-code`}
        style={{ color: accent, fontWeight: 'bold', fontFamily: 'monospace' }}
      >
        {state}
      </div>
      {/* Two lines on a phone, so the badge stays clear of the device under
          it; what the state means is in the panel's state card. */}
      {isNarrow ? null : (
        <div style={{ color: 'var(--netlab-text-secondary)', marginTop: 2 }}>{meaning(state)}</div>
      )}
    </Box>
  );
}

const PANEL_CARD: CSSProperties = {
  padding: 16,
  border: '1px solid var(--netlab-bg-surface)',
  borderRadius: 10,
  background: 'var(--netlab-bg-primary)',
};

const PANEL_LABEL: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--netlab-text-secondary)',
  marginBottom: 6,
};

/**
 * The connection as of the step being shown — the same two states the badges
 * on the diagram carry.
 *
 * This card used to show the engine's finished connection, so pressing
 * "connect" read ESTABLISHED here while the diagram still read CLOSED: the
 * handshake looked over before the learner had watched any of it.
 */
function ConnectionStateCard({
  nodeStates,
  started,
}: {
  nodeStates: { client: TcpState; server: TcpState };
  started: boolean;
}) {
  const t = useT();
  const meaning = useStateMeaning();
  const rows: [string, string, TcpState][] = [
    ['tcp-panel-client-state', 'Client', nodeStates.client],
    ['tcp-panel-server-state', 'Server', nodeStates.server],
  ];

  return (
    <div data-testid="tcp-connection-state" style={PANEL_CARD}>
      <div style={PANEL_LABEL}>{t('The connection right now', 'いまの接続の状態')}</div>
      <div style={{ display: 'grid', gap: 6, fontSize: 13, lineHeight: 1.5 }}>
        {rows.map(([testId, name, state]) => (
          <div key={testId}>
            {name}:{' '}
            <strong
              data-testid={testId}
              style={{ color: stateAccent(state), fontFamily: 'monospace' }}
            >
              {state}
            </strong>
            <span style={{ color: 'var(--netlab-text-secondary)' }}> — {meaning(state)}</span>
          </div>
        ))}
      </div>
      <div
        data-testid="tcp-connection-note"
        style={{ color: 'var(--netlab-text-secondary)', fontSize: 12, marginTop: 8 }}
      >
        {started
          ? t(
              'The same as the badges on the diagram: the state up to the step you are looking at.',
              '図の上の表示と同じです。いま見ているところまでの状態を示します。',
            )
          : t(
              'Nothing has been sent yet. Press "Start a connection".',
              'まだ何も送っていません。「接続を始める」を押してください。',
            )}
      </div>
    </div>
  );
}

function SeqNote({ numbers }: { numbers: ReturnType<typeof handshakeNumbers> }) {
  const t = useT();
  const { synSeq, localSeq, synAckSeq, remoteSeq } = numbers;
  return (
    <div
      data-testid="tcp-seq-note"
      style={{ fontFamily: 'system-ui, sans-serif', marginTop: 4, lineHeight: 1.6 }}
    >
      {t(
        `localSeq is the number of the client's next byte. The SYN carried SEQ ${synSeq}, and a SYN uses up one sequence number, so localSeq = ${synSeq} + 1 = ${localSeq}. In the same way remoteSeq = the SYN-ACK's SEQ ${synAckSeq} + 1 = ${remoteSeq}.`,
        `localSeq は、Client が次に送るバイトの番号です。SYN の SEQ は ${synSeq} で、SYN は番号を 1 つ使うので、localSeq = ${synSeq} + 1 = ${localSeq} です。同じように remoteSeq = SYN-ACK の SEQ ${synAckSeq} + 1 = ${remoteSeq} です。`,
      )}
    </div>
  );
}

/**
 * At a router's hop the step list and the packet structure show two TTLs, one
 * apart: the first as the packet reached the router, the second as it leaves.
 */
function TtlNote() {
  const t = useT();
  const { state } = useSimulation();
  const hop = state.selectedHop;
  const leaving = state.selectedPacket?.frame.payload.ttl;
  if (!hop || hop.event !== 'forward' || leaving === undefined || leaving === hop.ttl) return null;
  return (
    <div data-testid="tcp-ttl-note" style={{ lineHeight: 1.6 }}>
      {t(
        `Two TTLs at ${hop.nodeLabel}: the step list shows TTL ${hop.ttl}, the value as the packet reached ${hop.nodeLabel}. The packet structure below shows TTL ${leaving}, the value as it leaves, after ${hop.nodeLabel} took 1 off.`,
        `${hop.nodeLabel} では TTL が 2 つ出ます。ステップの一覧の TTL ${hop.ttl} は、パケットが ${hop.nodeLabel} に着いたときの値です。下のパケット構造の TTL ${leaving} は、${hop.nodeLabel} が 1 減らしたあと、出ていくときの値です。`,
      )}
    </div>
  );
}

/** Sequence numbers, header fields and the bytes: for a second look, closed at first. */
function MoreDetail({ connected }: { connected: boolean }) {
  const t = useT();
  const { engine, state } = useSimulation();
  const connections = engine.getTcpConnections();
  const selected = readSelectedSegment(state.selectedPacket);
  const activeTrace = state.traces.find((trace) => trace.packetId === state.currentTraceId);

  return (
    <details data-testid="tcp-more-detail" style={PANEL_CARD}>
      <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
        {t('A little more detail (numbers and bytes)', 'もう少し詳しく（番号とバイト列）')}
      </summary>
      <div style={{ display: 'grid', gap: 12, marginTop: 10, fontSize: 12, lineHeight: 1.6 }}>
        <div>
          {t(
            'A sequence number is the running number TCP puts on the data it sends. The handshake also fixes where each side starts counting, so a lost piece is noticed later and sent again. The starting number is different for every connection.',
            'シーケンス番号は、TCP が送るデータに付ける通し番号です。接続のやり取りで、数え始めの番号も決めます。だから、あとで欠けたデータに気づいて送り直せます。数え始めの番号は接続のたびに変わります。',
          )}
        </div>
        {/* The engine has run the whole handshake by the time the button
            returns, so its numbers were on screen before the first message had
            been watched. They are what the three messages agree on, and are
            shown once the learner has stepped to that point. */}
        {connections.length > 0 && !connected ? (
          <div data-testid="tcp-numbers-pending" style={{ color: 'var(--netlab-text-secondary)' }}>
            {t(
              'The numbers of this connection are settled by the three messages. They appear here once you have stepped through all three.',
              'この接続の番号は、3 回のやり取りで決まります。3 回目まで進めると、ここに出ます。',
            )}
          </div>
        ) : null}
        {(connected ? connections : []).map((connection) => (
          <div
            key={connection.id}
            data-testid="tcp-connection-numbers"
            style={{ fontFamily: 'monospace' }}
          >
            <div>
              {connection.srcIp}:{connection.srcPort} → {connection.dstIp}:{connection.dstPort}
            </div>
            <div style={{ color: 'var(--netlab-text-secondary)' }}>
              localSeq={connection.localSeq} localAck={connection.localAck} remoteSeq=
              {connection.remoteSeq}
            </div>
            <SeqNote numbers={handshakeNumbers(connection)} />
            {connection.negotiated ? (
              <div
                data-testid="tcp-negotiated"
                style={{ fontFamily: 'system-ui, sans-serif', marginTop: 4, lineHeight: 1.6 }}
              >
                {t(
                  `The SYN and SYN-ACK also carried options. Each end sends at most ${connection.negotiated.clientSendMss} bytes in a segment (MSS); window scaling is ${connection.negotiated.windowScaling ? 'in use' : 'not in use'}, and SACK is ${connection.negotiated.sackPermitted ? 'allowed' : 'not allowed'}. The next lesson, TCP Flow Control, shows what they do.`,
                  `SYN と SYN-ACK にはオプションも入っています。1 セグメントで送れるのは最大 ${connection.negotiated.clientSendMss} バイト（MSS）、ウィンドウスケールは${connection.negotiated.windowScaling ? '使います' : '使いません'}。SACK は${connection.negotiated.sackPermitted ? '使えます' : '使えません'}。次のレッスン「TCP のフロー制御」で、その働きを確かめます。`,
                )}
              </div>
            ) : null}
          </div>
        ))}
        <div>
          <div style={PANEL_LABEL}>
            {t(
              'Selected segment (a segment is one message TCP sends)',
              '選択中のセグメント（セグメント＝TCP が送る 1 通）',
            )}
          </div>
          {selected ? (
            <div style={{ fontFamily: 'monospace', display: 'grid', gap: 4 }}>
              <div style={{ color: 'var(--netlab-accent-cyan)', fontWeight: 'bold' }}>
                {activeTrace?.label ?? 'TCP'}
              </div>
              <div>
                {selected.src} → {selected.dst}
              </div>
              <div>Flags: {selected.flags}</div>
              <div>SEQ: {selected.seq}</div>
              <div>ACK: {selected.ack}</div>
              <div data-testid="tcp-selected-window">Window: {selected.window}</div>
              {selected.options ? (
                <div data-testid="tcp-selected-options">
                  Options: MSS {selected.options.mss}, window scale {selected.options.windowScale},{' '}
                  {selected.options.sackPermitted ? 'SACK permitted' : 'no SACK'}
                </div>
              ) : null}
            </div>
          ) : (
            <div style={{ color: 'var(--netlab-text-secondary)' }}>
              {t(
                'Step into an exchange to read its TCP header fields here.',
                '通信のステップを進めると、TCP ヘッダの値がここに出ます。',
              )}
            </div>
          )}
        </div>
        <TtlNote />
        <PacketStructureViewer />
      </div>
    </details>
  );
}

/** The states a learner picks from when predicting a handshake message (REQ-613). */
const PREDICTABLE: readonly TcpState[] = [
  'CLOSED',
  'LISTEN',
  'SYN_SENT',
  'SYN_RECEIVED',
  'ESTABLISHED',
];

interface Prediction {
  client?: TcpState;
  server?: TcpState;
}

const isComplete = (prediction: Prediction | undefined) =>
  prediction?.client !== undefined && prediction.server !== undefined;

/** Both ends' states once handshake message `index` has arrived, as the engine recorded it. */
function statesAfter(traces: PacketTrace[], index: number) {
  const trace = traces[index];
  return trace
    ? deriveNodeStates(traces, trace.packetId, -1, 'done', true)
    : { client: 'CLOSED' as TcpState, server: 'LISTEN' as TcpState };
}

const SELECT_STYLE: CSSProperties = {
  fontFamily: 'monospace',
  fontSize: 13,
  padding: '4px 6px',
  borderRadius: 6,
  border: '1px solid var(--netlab-border)',
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  minHeight: 32,
};

/** "Once ① SYN has arrived, the Client will be … and the Server …" — asked before it is sent. */
function PredictCard({
  index,
  prediction,
  onChange,
  disabled = false,
}: {
  index: number;
  prediction: Prediction;
  onChange: (next: Prediction) => void;
  /** Before "Start a connection": shown, so the note keeps its size, but not yet answerable. */
  disabled?: boolean;
}) {
  const t = useT();
  const segment = HANDSHAKE_ORDER[index]!;
  const end = (key: 'client' | 'server', label: string) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <span>{label}</span>
      <select
        data-testid={`tcp-predict-${key}`}
        value={prediction[key] ?? ''}
        disabled={disabled}
        onChange={(event) =>
          onChange({ ...prediction, [key]: (event.target.value || undefined) as TcpState })
        }
        style={SELECT_STYLE}
      >
        <option value="">{t('— pick —', '— 選ぶ —')}</option>
        {PREDICTABLE.map((state) => (
          <option key={state} value={state}>
            {state}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div
      data-testid="tcp-predict"
      data-segment={segment}
      style={{
        display: 'grid',
        gap: 4,
        padding: '6px 10px',
        borderRadius: 8,
        border: '1px dashed var(--netlab-accent-cyan)',
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      <div style={{ fontWeight: 700 }}>
        {t(
          `Predict first: once ${CIRCLED[index]} ${SEGMENT_NAME[segment]} has arrived, what will each end be? Then press ${CIRCLED[index]}.`,
          `先に予想：${CIRCLED[index]} ${SEGMENT_NAME[segment]} が届いたら、両端の状態は？ 選ぶと ${CIRCLED[index]} を押せます。`,
        )}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {end('client', 'Client')}
        {end('server', 'Server')}
      </div>
    </div>
  );
}

/** What the learner said against what happened, once the message has arrived. */
function PredictVerdict({
  index,
  prediction,
  actual,
}: {
  index: number;
  prediction: Prediction;
  actual: { client: TcpState; server: TcpState };
}) {
  const t = useT();
  const segment = HANDSHAKE_ORDER[index]!;
  const mark = (key: 'client' | 'server') => (prediction[key] === actual[key] ? '✓' : '✗');
  const right = prediction.client === actual.client && prediction.server === actual.server;
  return (
    <div
      data-testid={`tcp-verdict-${index + 1}`}
      data-correct={right ? 'true' : 'false'}
      style={{ fontSize: 12, lineHeight: 1.5 }}
    >
      {CIRCLED[index]} {SEGMENT_NAME[segment]}:{' '}
      {t(
        `you said Client ${prediction.client}, Server ${prediction.server}. It is Client ${actual.client} ${mark('client')}, Server ${actual.server} ${mark('server')}.`,
        `予想は Client ${prediction.client}、Server ${prediction.server}。結果は Client ${actual.client} ${mark('client')}、Server ${actual.server} ${mark('server')}。`,
      )}
    </div>
  );
}

/** "seq=x ack=y" as the engine recorded it on a handshake message. */
function segmentNumbersText(numbers: { seq: number; ack?: number }, segment: HandshakeSegment) {
  const names: Record<HandshakeSegment, [string, string | null]> = {
    syn: ['x', null],
    'syn-ack': ['y', 'x+1'],
    ack: ['x+1', 'y+1'],
  };
  const [seqName, ackName] = names[segment];
  return numbers.ack === undefined || ackName === null
    ? `seq=${numbers.seq} (${seqName})`
    : `seq=${numbers.seq} (${seqName}) ack=${numbers.ack} (${ackName})`;
}

function TcpHandshakeDemoInner() {
  const t = useT();
  const { engine, state } = useSimulation();
  const phrase = useSegmentPhrase();
  const activeConnection = engine.getTcpConnections()[0] ?? null;
  // A message shown whole (selected, not stepped) counts once its marker rests.
  const inFlight = useJourneyInFlight();
  const shownWholeAtRest =
    state.currentTraceId !== null &&
    state.currentStep < 0 &&
    state.selectedHop === null &&
    state.status !== 'running' &&
    !inFlight;
  const nodeStates = deriveNodeStates(
    state.traces,
    state.currentTraceId,
    state.currentStep,
    state.status,
    activeConnection !== null,
    shownWholeAtRest,
  );
  const handshakeRecorded = state.traces[0]?.label === 'TCP SYN';
  // After "Disconnect" the recording is the close, and the explainer teaches it (REQ-471).
  const closing = state.traces[0]?.label === 'TCP FIN';
  const shown: ExchangeSegment | null = (closing ? shownTeardownSegment : shownHandshakeSegment)(
    state.traces,
    state.currentTraceId,
    state.currentStep,
    state.status,
  );
  const order: readonly ExchangeSegment[] = closing ? TEARDOWN_ORDER : HANDSHAKE_ORDER;

  // The message on screen, and whether it has reached the far end yet.
  const currentIndex = state.traces.findIndex((trace) => trace.packetId === state.currentTraceId);
  const currentTrace = currentIndex >= 0 ? state.traces[currentIndex] : undefined;
  const deliverIndex = currentTrace?.hops.findIndex((hop) => hop.event === 'deliver') ?? -1;
  const currentArrived =
    currentTrace !== undefined &&
    (state.status === 'done' ||
      shownWholeAtRest ||
      (deliverIndex >= 0 && state.currentStep >= deliverIndex));

  // Predictions and arrivals belong to one recording of the handshake (REQ-613).
  const recording = handshakeRecorded ? (state.traces[0]?.packetId ?? null) : null;
  const [predictions, setPredictions] = useState<{ recording: string | null; list: Prediction[] }>({
    recording: null,
    list: [],
  });
  const [landed, setLanded] = useState<{ recording: string | null; count: number }>({
    recording: null,
    count: 0,
  });
  const predictionList = predictions.recording === recording ? predictions.list : [];
  const landedCount = landed.recording === recording ? landed.count : 0;
  const arrivedThrough = handshakeRecorded && currentArrived ? currentIndex + 1 : 0;
  useEffect(() => {
    if (arrivedThrough > landedCount) setLanded({ recording, count: arrivedThrough });
  }, [arrivedThrough, landedCount, recording]);
  const nextToSend = handshakeRecorded && landedCount < HANDSHAKE_ORDER.length ? landedCount : -1;
  const canPlay = (index: number) =>
    closing || index < landedCount || (index === nextToSend && isComplete(predictionList[index]));
  const numbers = activeConnection ? handshakeSegmentNumbers(activeConnection) : null;
  // Hop by hop is for a closer look once the three have been watched (or for the close).
  const showHopSteps = closing || (handshakeRecorded && landedCount >= HANDSHAKE_ORDER.length);
  // Both ends connected as of the step being shown, not as of the engine.
  const connected = nodeStates.client === 'ESTABLISHED' && nodeStates.server === 'ESTABLISHED';
  const { isNarrow } = useViewport();
  const badges = (
    <>
      <StateBadge
        label={t('Client State', 'クライアントの状態')}
        state={nodeStates.client}
        place={isNarrow ? { left: 8, top: 8 } : { left: 24, top: 60 }}
        testId="tcp-client-state"
      />
      <StateBadge
        label={t('Server State', 'サーバの状態')}
        state={nodeStates.server}
        place={isNarrow ? { right: 8, top: 8 } : { right: 24, top: 60 }}
        testId="tcp-server-state"
      />
    </>
  );

  const {
    connect: handleConnect,
    disconnect: handleDisconnect,
    playSegment,
  } = tcpHandshakeLessonActions(engine);
  const { topology } = useNetlabContext();

  // What drives the handshake: the prediction, then one button per segment, tied to its telephone
  // phrase (the handshake's three, or after "Disconnect" the close's four). Beside the diagram on a
  // narrow screen, as short buttons in one row; on a wide one in the panel, as a note this tall over
  // the canvas left its devices a corner (TC-842).
  const segmentButtons = (
    <>
      {state.traces.length === 0 ? (
        <LessonPinned order={0}>
          <PredictCard index={0} prediction={{}} onChange={() => undefined} disabled />
        </LessonPinned>
      ) : nextToSend >= 0 ? (
        <LessonPinned order={0}>
          <PredictCard
            key={`${recording}-${nextToSend}`}
            index={nextToSend}
            prediction={predictionList[nextToSend] ?? {}}
            onChange={(next) => {
              const list = [...predictionList];
              list[nextToSend] = next;
              setPredictions({ recording, list });
            }}
          />
        </LessonPinned>
      ) : null}
      <LessonPinned order={1}>
        <div
          data-testid="tcp-handshake-gloss"
          style={
            isNarrow
              ? {
                  display: 'grid',
                  gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))`,
                  gap: 6,
                }
              : { display: 'grid', gap: 4, margin: '6px 0' }
          }
        >
          {order.map((segment, index) => {
            const active = shown === segment;
            return (
              <button
                key={segment}
                type="button"
                data-testid={`tcp-jump-${index + 1}`}
                aria-pressed={active}
                disabled={state.traces.length === 0 || !canPlay(index)}
                onClick={() => playSegment(index)}
                style={{
                  textAlign: 'left',
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: `2px solid ${active ? 'var(--netlab-accent-cyan)' : 'var(--netlab-border)'}`,
                  background: 'var(--netlab-bg-surface)',
                  color: 'var(--netlab-text-primary)',
                  fontSize: 14,
                  fontWeight: active ? 700 : 400,
                  cursor: canPlay(index) ? 'pointer' : 'not-allowed',
                  opacity: state.traces.length > 0 && !canPlay(index) ? 0.6 : 1,
                }}
              >
                {CIRCLED[index]} {SEGMENT_NAME[segment]}
                {isNarrow ? null : (
                  <>
                    ＝{phrase(segment)}
                    <span style={{ color: 'var(--netlab-text-secondary)', fontSize: 12 }}>
                      {' '}
                      {SEGMENT_SPEAKER[segment] === 'client'
                        ? 'Client → Server'
                        : 'Server → Client'}
                    </span>
                  </>
                )}
                {!closing && numbers && index < landedCount ? (
                  <span
                    data-testid={`tcp-seg-numbers-${index + 1}`}
                    style={{
                      display: 'block',
                      fontFamily: 'monospace',
                      fontSize: 12,
                      color: 'var(--netlab-accent-cyan)',
                    }}
                  >
                    {segmentNumbersText(
                      numbers[segment as HandshakeSegment],
                      segment as HandshakeSegment,
                    )}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </LessonPinned>
    </>
  );
  const verdicts =
    !closing && landedCount > 0 ? (
      <div data-testid="tcp-verdicts" style={{ display: 'grid', gap: 2, margin: '4px 0' }}>
        {HANDSHAKE_ORDER.slice(0, landedCount).map((segment, index) =>
          isComplete(predictionList[index]) ? (
            <PredictVerdict
              key={segment}
              index={index}
              prediction={predictionList[index]!}
              actual={statesAfter(state.traces, index)}
            />
          ) : null,
        )}
      </div>
    ) : null;

  return (
    <LessonSplit pinned>
      <LessonCanvas
        canvas={
          <>
            <NetlabCanvas />
            {isNarrow ? badges : null}
          </>
        }
      >
        <LessonPinned order={10}>
          <div
            data-testid="lesson-step-status"
            aria-live="polite"
            style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}
          >
            {currentTrace && shown
              ? currentArrived
                ? t(
                    `${CIRCLED[currentIndex]} ${SEGMENT_NAME[shown]} has reached the ${SEGMENT_SPEAKER[shown] === 'client' ? 'Server' : 'Client'}.`,
                    `${CIRCLED[currentIndex]} ${SEGMENT_NAME[shown]} が ${SEGMENT_SPEAKER[shown] === 'client' ? 'Server' : 'Client'} に届きました。`,
                  )
                : t(
                    `${CIRCLED[currentIndex]} ${SEGMENT_NAME[shown]} is on its way…`,
                    `${CIRCLED[currentIndex]} ${SEGMENT_NAME[shown]} を送っています…`,
                  )
              : nextToSend >= 0
                ? t(
                    `Predict both ends, then press ${CIRCLED[nextToSend]}.`,
                    `両端を予想してから ${CIRCLED[nextToSend]} を押します。`,
                  )
                : closing
                  ? t('Press ① to send the first FIN.', '① を押して最初の FIN を送ります。')
                  : null}
          </div>
        </LessonPinned>
        <LessonPinned>
          <LessonNote
            data-canvas-overlay=""
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              flexWrap: 'wrap',
              zIndex: 20,
              ...(isNarrow ? { padding: 0 } : {}),
            }}
          >
            <button
              type="button"
              data-testid="tcp-connect"
              disabled={activeConnection !== null}
              onClick={() => void handleConnect()}
              style={{
                padding: '8px 14px',
                borderRadius: 6,
                border: 'none',
                background: activeConnection ? 'var(--netlab-border)' : '#0f766e',
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: activeConnection ? 'not-allowed' : 'pointer',
              }}
            >
              {t('▶ Start a connection (TCP)', '▶ 接続を始める（TCP）')}
            </button>
            <button
              type="button"
              data-testid="tcp-disconnect"
              disabled={activeConnection === null}
              onClick={() => void handleDisconnect()}
              style={{
                padding: '8px 14px',
                borderRadius: 6,
                border: '1px solid var(--netlab-border)',
                background: activeConnection
                  ? 'var(--netlab-bg-elevated)'
                  : 'var(--netlab-bg-primary)',
                color: activeConnection
                  ? 'var(--netlab-text-primary)'
                  : 'var(--netlab-text-secondary)',
                fontSize: 14,
                cursor: activeConnection ? 'pointer' : 'not-allowed',
              }}
            >
              {t('Disconnect', '切断する')}
            </button>
            <span
              data-testid="tcp-next-hint"
              style={{ color: 'var(--netlab-text-secondary)', fontSize: 13 }}
            >
              {closing
                ? t('Now press ①, ②, ③, ④, in order.', '次に、①②③④ を順に押します。')
                : handshakeRecorded
                  ? t(
                      'Now predict, then press ①, ②, ③, in order.',
                      '次に、予想してから ①②③ を順に押します。',
                    )
                  : t('Press this first.', 'まずこれを押します。')}
            </span>
          </LessonNote>
        </LessonPinned>

        <LessonNote
          data-testid="tcp-teaching-flow"
          data-canvas-overlay=""
          style={{
            position: 'absolute',
            // Bottom-left, clear of both state badges. In the top-right it sat
            // on top of the Server State badge and hid it completely — on the
            // lesson whose whole subject is what those two states do.
            left: 16,
            bottom: 16,
            width: 360,
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--netlab-bg-surface)',
            background: 'color-mix(in srgb, var(--netlab-bg-panel) 94%, transparent)',
            color: 'var(--netlab-text-primary)',
            fontSize: 13,
            lineHeight: 1.6,
            zIndex: 20,
          }}
        >
          <div style={{ color: 'var(--netlab-accent-cyan)', fontWeight: 'bold' }}>
            {t('How TCP works', 'TCP のしくみ')}
          </div>
          <div
            data-testid="lesson-lead"
            style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.6, margin: '2px 0 6px' }}
          >
            {closing
              ? t(
                  'Closing takes four messages: each side says it is done, and the other agrees.',
                  '切断は 4 回のやり取りです。それぞれが「終わります」と言い、相手が「わかりました」と返します。',
                )
              : t(
                  'TCP checks "hello, can you hear me?" before it sends anything.',
                  'TCP は、話す前に「もしもし」と確かめ合ってから送ります。',
                )}
          </div>
          <div data-testid="tcp-brief-purpose">
            {closing
              ? t(
                  'Each side closes its own direction: a FIN says "I have nothing more to send", and an ACK answers it. Press one to watch it travel.',
                  'それぞれが自分の送る向きを閉じます。FIN は「もう送るものはありません」、ACK はその返事です。押すと、その通信が動きます。',
                )
              : t(
                  'The check takes three messages, like starting a phone call. Press one to watch it travel.',
                  '確かめ合いは 3 回です。電話のかけ始めと同じです。押すと、その通信が動きます。',
                )}
          </div>
          {isNarrow ? segmentButtons : null}
          {isNarrow ? (
            <div
              data-testid="tcp-handshake-phrases"
              style={{ display: 'grid', gap: 2, margin: '6px 0' }}
            >
              {order.map((segment, index) => (
                <div key={segment}>
                  {CIRCLED[index]} {SEGMENT_NAME[segment]}＝{phrase(segment)}
                  <span style={{ color: 'var(--netlab-text-secondary)', fontSize: 12 }}>
                    {' '}
                    {SEGMENT_SPEAKER[segment] === 'client' ? 'Client → Server' : 'Server → Client'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          {isNarrow ? verdicts : null}
          {closing ? (
            <div data-testid="tcp-time-wait-why" style={{ marginBottom: 4 }}>
              {t(
                'Why the Client waits in TIME_WAIT after ③: if its last ACK (④) is lost, the Server sends its FIN again, and only a Client that is still waiting can answer it. The wait, twice the longest time a segment can live in the network (2 × MSL), also lets old segments of this connection die out before the same ports are used again.',
                '③ のあと Client が TIME_WAIT で待つ理由：最後の ACK（④）が失われると、Server は FIN を送り直します。まだ待っている Client でなければ、それに答えられません。待つ時間はセグメントがネットワークで生きられる最長時間の 2 倍（2 × MSL）で、この接続の古いセグメントが消えてから同じポートを使えるようにする役目もあります。',
              )}
            </div>
          ) : null}
          <div
            data-testid="tcp-state-follows-step"
            style={{ color: 'var(--netlab-text-secondary)' }}
          >
            {t(
              'The state shown at each end is the state up to the step you are looking at. An end changes only when a message reaches it.',
              '両端の「状態」は、いま見ているところまでの結果です。通信が届いた側だけが変わります。',
            )}
          </div>
          <details data-testid="lesson-more" style={{ marginTop: 6 }}>
            <summary style={{ cursor: 'pointer' }}>
              {t('A little more detail', 'もう少し詳しく')}
            </summary>
            <div style={{ marginTop: 4, color: 'var(--netlab-text-secondary)' }}>
              {t(
                'Closing takes four messages: FIN → ACK → FIN → ACK. Once the three messages have been watched, the panel can walk one message hop by hop; the address lookups (ARP), question and answer, are steps there too, so one message takes several steps.',
                '切断は 4 回のやり取りです：FIN → ACK → FIN → ACK。3 回のやり取りを見終えると、パネルで 1 通をホップごとにたどれます。そこでは相手の番号を調べる ARP の質問と答えも 1 ステップなので、1 通に何ステップもかかります。',
              )}
            </div>
          </details>
        </LessonNote>

        {/* The telephone phrase, said on the diagram between the two ends
            while that segment is the one being shown. */}
        {shown ? (
          <LessonPinned order={11}>
            <LessonNote
              labelsDevice
              data-testid="tcp-speech"
              data-segment={shown}
              data-speaker={SEGMENT_SPEAKER[shown]}
              style={{
                position: 'absolute',
                top: 60,
                left: 256,
                right: 256,
                padding: '6px 10px',
                borderRadius: 10,
                border: '1px solid var(--netlab-accent-cyan)',
                background: 'color-mix(in srgb, var(--netlab-bg-panel) 92%, transparent)',
                color: 'var(--netlab-text-primary)',
                textAlign: 'center',
                pointerEvents: 'none',
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 700 }}>{phrase(shown)}</div>
              <div style={{ fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
                {SEGMENT_NAME[shown]}:{' '}
                {SEGMENT_SPEAKER[shown] === 'client' ? 'Client → Server' : 'Server → Client'}
              </div>
              {!closing && numbers && currentArrived ? (
                <div
                  data-testid="tcp-speech-numbers"
                  style={{
                    fontSize: 12,
                    fontFamily: 'monospace',
                    color: 'var(--netlab-accent-cyan)',
                  }}
                >
                  {segmentNumbersText(
                    numbers[shown as HandshakeSegment],
                    shown as HandshakeSegment,
                  )}
                </div>
              ) : null}
            </LessonNote>
          </LessonPinned>
        ) : null}

        {isNarrow ? null : badges}
      </LessonCanvas>

      <LessonPanel
        defaultWidth={520}
        maxWidth={760}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
          overflow: 'auto',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 16 }}>
          {isNarrow ? null : (
            <div data-testid="tcp-driver" style={PANEL_CARD}>
              {segmentButtons}
              {verdicts}
            </div>
          )}
          <ConnectionStateCard nodeStates={nodeStates} started={state.traces.length > 0} />
          {showHopSteps ? (
            <div data-testid="tcp-hop-steps" style={{ display: 'grid', gap: 6 }}>
              <div style={PANEL_LABEL}>
                {t(
                  'Inside one message, hop by hop (the address lookups, ARP, are steps too)',
                  '1 通の中をホップごとに（相手を調べる ARP も 1 ステップ）',
                )}
              </div>
              <StepControls />
            </div>
          ) : null}
          {/* Which messages ask ARP, as the recorded exchange does (REQ-472). */}
          {showHopSteps ? (
            <div
              data-testid="tcp-arp-note"
              style={{ color: 'var(--netlab-text-secondary)', fontSize: 12, lineHeight: 1.6 }}
            >
              {closing
                ? t(tcpTeardownArpNote.en, tcpTeardownArpNote.ja)
                : t(tcpArpNote.en, tcpArpNote.ja)}
            </div>
          ) : null}
          <MoreDetail connected={connected} />
          {state.traces.length > 0 ? (
            <LessonChallenges
              lessonId="tcp-handshake"
              challenges={tcpHandshakeChallenges(
                tcpHandshakeObservation(state, topology, nodeStates),
              )}
            />
          ) : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

/** The devices closer together on a phone, so the fit draws them (and their addresses) larger. */
const PHONE_POSITIONS: PhonePositions = {
  'client-1': { x: 0, y: 0 },
  'router-1': { x: 125, y: 0 },
  'server-1': { x: 250, y: 0 },
};

export default function TcpHandshakeDemo() {
  const params = new URLSearchParams(window.location.search);
  const sandboxIntroId = params.get('intro') ?? null;
  const tutorialId = sandboxIntroId ? null : (params.get('tutorial') ?? null);
  const sandboxEnabled = params.get('sandbox') === '1';
  const { embedded, embedMode, parentOrigin } = readDemoEmbedParams();
  const tutorialProps = tutorialId ? { tutorialId } : {};

  const phone = usePhoneTopology(TOPOLOGY, PHONE_POSITIONS);
  return (
    <DemoShell
      title="TCP Handshake"
      desc="Inspect a 3-way handshake and 4-step teardown across a routed path, with state badges, active connections, and packet-byte detail."
      embedded={embedded}
    >
      <NetlabProvider
        key={phone.layout}
        topology={phone.topology}
        sandboxEnabled={sandboxEnabled}
        {...(sandboxEnabled ? { sandboxControlMode: 'sandbox-owns' as const } : {})}
        {...(embedMode !== undefined ? { embedMode } : {})}
        {...(parentOrigin !== undefined ? { parentOrigin } : {})}
        {...(sandboxEnabled && sandboxIntroId ? { sandboxIntroId } : {})}
        {...tutorialProps}
      >
        <SimulationProvider>
          <TcpHandshakeDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
