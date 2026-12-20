import { useT } from '../localeContext';
import { useEffect, useState, type CSSProperties } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonPinned,
  LessonSplit,
} from '../components/LessonPanel';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { LESSON_CARD, LESSON_LABEL, LESSON_TEAL_BUTTON } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  cutForLink,
  udpChallenges,
  udpDatagram,
  udpLessonActions,
  udpObservation,
} from './udpChallenges';

const DEFAULT_PORT = 7777;
const DEFAULT_PAYLOAD = 'hello';

const BUTTON_STYLE: CSSProperties = {
  // A label is one unit: 「UDP を送る → ポート 7777」 broke after 「ポ」.
  whiteSpace: 'nowrap',
  ...LESSON_TEAL_BUTTON,
};

// The plain first line of the lesson: larger than everything around it, and
// in the reading face rather than the monospace the readouts use.
const LEAD_STYLE: CSSProperties = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 16,
  fontWeight: 700,
  lineHeight: 1.6,
  margin: '2px 0 6px',
};

const DETAIL_STYLE: CSSProperties = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  lineHeight: 1.7,
};

// The second send is a harmless experiment. Painted red it read as "danger"
// and a learner did not dare press it.
const SECONDARY_BUTTON_STYLE: CSSProperties = {
  whiteSpace: 'nowrap',
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--netlab-border)',
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  cursor: 'pointer',
  fontSize: 13,
};

const INPUT_STYLE: CSSProperties = {
  background: 'var(--netlab-bg-surface)',
  border: '1px solid var(--netlab-border)',
  borderRadius: 6,
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 12,
  padding: '6px 8px',
  width: 120,
};

function buildTopology(): NetworkTopology {
  return {
    nodes: [
      {
        id: 'client-1',
        type: 'client',
        position: { x: 70, y: 220 },
        data: {
          label: 'Client',
          role: 'client',
          layerId: 'l7',
          ip: '10.0.0.10',
          mac: '02:00:00:00:00:0a',
        },
      },
      {
        id: 'switch-1',
        type: 'switch',
        position: { x: 310, y: 220 },
        data: {
          label: 'SW1',
          role: 'switch',
          layerId: 'l2',
          ports: [
            { id: 'fa0/1', name: 'fa0/1', macAddress: '00:00:00:01:00:01' },
            { id: 'fa0/2', name: 'fa0/2', macAddress: '00:00:00:01:00:02' },
          ],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 550, y: 220 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.0.20',
          mac: '02:00:00:00:00:0b',
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'client-1', target: 'switch-1', type: 'smoothstep' },
      { id: 'e2', source: 'switch-1', target: 'server-1', type: 'smoothstep' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

/** The lesson's network: Client — SW1 — Server, exported for its challenge tests. */
export const UDP_TOPOLOGY = buildTopology();
const TOPOLOGY = UDP_TOPOLOGY;

const IP_HEADER_BYTES = 20;
/** What "Send Large" sends. */
const LARGE_PAYLOAD_BYTES = 4000;
const UDP_HEADER_BYTES = 8;
/** The usual Ethernet MTU: the largest IP packet one link carries in one piece. */
const ETHERNET_MTU = 1500;

/** What a UDP send of this many payload bytes amounts to, in bytes and pieces. */
export function describeUdpSize(payloadBytes: number): {
  udpBytes: number;
  ipBytes: number;
  overEthernetMtu: boolean;
  /** Payload bytes per IPv4 fragment on a 1500-byte link, when it must split. */
  realFragments: number[];
} {
  const udpBytes = payloadBytes + UDP_HEADER_BYTES;
  const ipBytes = udpBytes + IP_HEADER_BYTES;
  const overEthernetMtu = ipBytes > ETHERNET_MTU;
  // A fragment carries a multiple of 8 data bytes, except the last one.
  const perFragment = Math.floor((ETHERNET_MTU - IP_HEADER_BYTES) / 8) * 8;
  const realFragments: number[] = [];
  if (overEthernetMtu) {
    for (let left = udpBytes; left > 0; left -= perFragment) {
      realFragments.push(Math.min(left, perFragment));
    }
  }
  return { udpBytes, ipBytes, overEthernetMtu, realFragments };
}

/** One piece of the large datagram, as the Client cuts it (REQ-615). */
export interface UdpFragmentRow {
  /** The IP header's fragment offset, in 8-byte units. */
  offsetUnits: number;
  offsetBytes: number;
  /** More Fragments: another piece follows. */
  mf: boolean;
  totalLength: number;
  dataBytes: number;
}

/** The pieces a datagram of this many payload bytes is cut into for a 1500-byte link. */
export function udpFragmentRows(payloadBytes: number): UdpFragmentRow[] {
  const packet = udpDatagram(UDP_TOPOLOGY, DEFAULT_PORT, 'X'.repeat(payloadBytes));
  if (!packet) return [];
  return cutForLink(packet).map(({ frame: { payload: ip } }) => {
    const offsetUnits = ip.fragmentOffset ?? 0;
    const totalLength = ip.totalLength ?? IP_HEADER_BYTES + UDP_HEADER_BYTES + payloadBytes;
    return {
      offsetUnits,
      offsetBytes: offsetUnits * 8,
      mf: ip.flags?.mf === true,
      totalLength,
      dataBytes: totalLength - IP_HEADER_BYTES,
    };
  });
}

/** How many pieces the recorded trace actually carried the datagram in. */
export function recordedPieces(trace: PacketTrace): number {
  return trace.hops.reduce((max, hop) => Math.max(max, hop.fragmentCount ?? 1), 1);
}

export default function UdpDemo() {
  return (
    <DemoShell
      title="UDP Datagram"
      desc="Send one UDP message: it goes at once, with no greeting and no check that it arrived. Compare with TCP."
    >
      <NetlabProvider topology={TOPOLOGY}>
        <SimulationProvider>
          <UdpDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}

function UdpDemoInner() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state, isRecomputing } = useSimulation();
  const [port, setPort] = useState(DEFAULT_PORT);
  const [payload, setPayload] = useState(DEFAULT_PAYLOAD);
  const [sentPayloadBytes, setSentPayloadBytes] = useState<number | null>(null);
  // The large send asks first (REQ-615): how many pieces, then the pieces go.
  const [askingPieces, setAskingPieces] = useState(false);
  const [large, setLarge] = useState<{ guess: number; ids: string[] } | null>(null);
  const inFlight = useJourneyInFlight();

  const activeTrace = state.currentTraceId
    ? (state.traces.find((t) => t.packetId === state.currentTraceId) ?? null)
    : null;

  const { send, sendFragmented } = udpLessonActions(engine, sendPacket, topology);
  const sendSmallPayload = async () => {
    setAskingPieces(false);
    setLarge(null);
    setSentPayloadBytes(new TextEncoder().encode(payload).length);
    await send(port, payload);
  };
  const sendLargeAs = async (guess: number) => {
    setAskingPieces(false);
    setSentPayloadBytes(LARGE_PAYLOAD_BYTES);
    const ids = await sendFragmented(port, 'X'.repeat(LARGE_PAYLOAD_BYTES));
    setLarge({ guess, ids });
    // The pieces cross one after another, from the first.
    if (ids[0]) engine.selectTrace(ids[0]);
  };
  const largeShown =
    large !== null && activeTrace !== null && large.ids.includes(activeTrace.packetId);
  const pieceIndex =
    largeShown && large && activeTrace ? large.ids.indexOf(activeTrace.packetId) : -1;
  const lastPiece = large !== null && pieceIndex === large.ids.length - 1;
  // What the send did is said once its last packet has been seen to arrive (REQ-695).
  const settled = activeTrace && !inFlight && (!largeShown || lastPiece) ? activeTrace : null;
  // Once a piece has arrived, the next one sets off.
  const nextPiece = large && pieceIndex >= 0 && !lastPiece ? large.ids[pieceIndex + 1] : undefined;
  useEffect(() => {
    if (nextPiece && !inFlight && state.currentStep < 0) engine.selectTrace(nextPiece);
  }, [nextPiece, inFlight, state.currentStep, engine]);

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas holdUnreached />}>
        <LessonNote
          data-testid="lesson-brief"
          data-canvas-overlay=""
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            maxWidth: 420,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'color-mix(in srgb, var(--netlab-bg-primary) 90%, transparent)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            color: 'var(--netlab-text-primary)',
            fontFamily: 'monospace',
            fontSize: 11,
            lineHeight: 1.5,
            backdropFilter: 'blur(8px)',
          }}
        >
          <div style={{ color: 'var(--netlab-text-secondary)', fontWeight: 700 }}>
            {t('How UDP works', 'UDP のしくみ')}
          </div>
          <div data-testid="lesson-lead" style={LEAD_STYLE}>
            {t(
              'TCP is a phone call; UDP is a postcard. Nobody checks that a postcard arrived.',
              'TCP は電話、UDP ははがき。はがきは、届いたかどうかを確かめません。',
            )}
          </div>
          <div style={DETAIL_STYLE}>
            {t(
              'UDP sends one message straight away, with no greeting first (TCP\'s "hello?"). It does not check that the message arrived, and does not send it again if it is lost. That is less work, so it is quick.',
              'UDP は、送る前のあいさつ（TCP の「もしもし」）をしません。いきなり 1 通送ります。届いたかも確かめず、なくなっても送り直しません。そのぶん手間が少なく、速く送れます。',
            )}
          </div>
          {/* The contrast with TCP as a picture of its own: learners who read
              "no handshake" in a sentence kept "handshake" and lost the "no". */}
          <div
            data-testid="udp-compare"
            style={{
              ...DETAIL_STYLE,
              display: 'grid',
              gridTemplateColumns: 'auto 1fr 1fr',
              gap: '2px 10px',
              marginTop: 8,
            }}
          >
            <span />
            <strong>{t('TCP (phone call)', 'TCP（電話）')}</strong>
            <strong>{t('UDP (postcard)', 'UDP（はがき）')}</strong>
            <span>{t('Greeting first', '送る前のあいさつ')}</span>
            <span>{t('Yes, 3 messages', 'する（3 回）')}</span>
            <strong>{t('None', 'しない')}</strong>
            <span>{t('Checks arrival', '届いたかの確認')}</span>
            <span>{t('Yes', 'する')}</span>
            <strong>{t('None', 'しない')}</strong>
          </div>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel
        defaultWidth={400}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        {/* Padded, and each card may shrink: without either, the cards ran
            under the right edge of the screen and their borders were cut. */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 12,
            minWidth: 0,
            boxSizing: 'border-box',
          }}
        >
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('UDP CONTROLS', 'UDP の操作')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--netlab-text-secondary)',
                  fontSize: 12,
                }}
              >
                {t('Port (which door at the server):', 'ポート（相手の窓口の番号）:')}
                <input
                  data-testid="udp-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(Number(e.target.value))}
                  style={INPUT_STYLE}
                />
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--netlab-text-secondary)',
                  fontSize: 12,
                }}
              >
                {t('Payload (what to send):', '中身（送る文字）:')}
                <input
                  data-testid="udp-payload"
                  type="text"
                  value={payload}
                  onChange={(e) => setPayload(e.target.value)}
                  style={{ ...INPUT_STYLE, width: 180 }}
                />
              </label>
              {/* The course called a switch's socket a port; this is the other sense. */}
              <div
                data-testid="udp-port-gloss"
                style={{ ...DETAIL_STYLE, color: 'var(--netlab-text-secondary)' }}
              >
                {t(
                  'A port here is not a socket for a cable: it is the number of a window inside a machine. The address picks the machine; the port picks which program on it gets the data.',
                  'ここでいうポートは、ケーブルの差し込み口ではなく、機器の中の窓口の番号です。住所で機器を選び、ポートでその中のどのプログラムに渡すかを選びます。',
                )}
              </div>
              {/* Under the diagram on a phone, so the pieces are seen crossing (REQ-695). */}
              <LessonPinned>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    data-testid="demo-primary-action"
                    onClick={sendSmallPayload}
                    disabled={isRecomputing}
                    style={BUTTON_STYLE}
                  >
                    {t(`Send UDP → port ${port}`, `UDP を送る → ポート ${port}`)}
                  </button>
                  <button
                    onClick={() => setAskingPieces(true)}
                    disabled={isRecomputing}
                    data-testid="udp-send-large"
                    style={SECONDARY_BUTTON_STYLE}
                  >
                    {t('Send Large (4000 B)', '大きく送る（4000 バイト）')}
                  </button>
                </div>
              </LessonPinned>
              <div
                data-testid="udp-large-hint"
                style={{ ...DETAIL_STYLE, color: 'var(--netlab-text-secondary)' }}
              >
                {t(
                  '"Send Large" is safe to press: nothing breaks. A packet has a size limit on each link, the MTU (usually 1500 bytes), and anything bigger is cut into pieces. You will be asked how many pieces before it goes.',
                  '「大きく送る」は、試しに押して大丈夫です。何も壊れません。パケットの大きさには上限（MTU。ふつう 1500 バイト）があり、それより大きいものはいくつかに分けて送ります。送る前に、何個に分かれるかを予想します。',
                )}
              </div>
            </div>
          </div>

          {askingPieces ? (
            <LessonPinned order={1}>
              <PiecesQuestion onGuess={(guess) => void sendLargeAs(guess)} />
            </LessonPinned>
          ) : null}

          {largeShown && large ? (
            lastPiece && !inFlight ? (
              <UdpFragmentsResult guess={large.guess} />
            ) : (
              <div data-testid="udp-piece-crossing" style={{ ...LESSON_CARD, ...DETAIL_STYLE }}>
                {t(
                  `Piece ${pieceIndex + 1} of ${large.ids.length} is crossing…`,
                  `${large.ids.length} 個のうち ${pieceIndex + 1} 個目を送っています…`,
                )}
              </div>
            )
          ) : null}

          {/* The main idea first — it went without a greeting and without a
              check — and the byte sum after it. */}
          {settled && (
            <div
              data-testid="udp-sent-result"
              style={{
                ...LESSON_CARD,
                ...DETAIL_STYLE,
                fontSize: 14,
                fontWeight: 700,
                color: 'var(--netlab-accent-green)',
              }}
            >
              {largeShown
                ? t(
                    'Sent straight away, with no greeting: one datagram, carried in pieces. UDP did not check that it arrived, and if one piece had been lost the whole datagram would be lost: no resend.',
                    'あいさつなしで、いきなり送りました。データグラムは 1 つで、いくつかに分けて運ばれました。UDP は届いたかを確かめません。部分が 1 つでもなくなればデータグラム全体が失われ、送り直しもしません。',
                  )
                : t(
                    'Sent straight away, with no greeting: this one message is the whole exchange. UDP did not check that it arrived, and if it had been lost UDP would do nothing: no resend.',
                    'あいさつなしで、いきなり送りました。通信はこの 1 通だけです。UDP は、届いたかどうかを確かめていません。もし途中でなくなっても、何もしません（送り直しません）。',
                  )}
            </div>
          )}

          {activeTrace && (
            <LessonChallenges
              lessonId="udp"
              pending={!settled}
              challenges={udpChallenges(udpObservation(state, topology))}
            />
          )}

          {settled && sentPayloadBytes !== null && !largeShown && (
            <UdpSizeResult payloadBytes={sentPayloadBytes} pieces={recordedPieces(settled)} />
          )}

          {settled && (
            <>
              {/* Each panel carries its own heading; an outer label repeated it. */}
              <TraceSummary holdUnreached />
              <div
                data-testid="lesson-trace-timeline"
                style={{
                  border: '1px solid var(--netlab-border-subtle)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <PacketTimeline holdUnreached />
              </div>
              <HopInspector holdUnreached />
            </>
          )}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

function UdpSizeResult({ payloadBytes, pieces }: { payloadBytes: number; pieces: number }) {
  const t = useT();
  const size = describeUdpSize(payloadBytes);
  const real = size.realFragments;

  return (
    <div
      data-testid="udp-size-result"
      data-pieces={pieces}
      style={{ ...LESSON_CARD, ...DETAIL_STYLE, fontSize: 12 }}
    >
      <div style={LESSON_LABEL}>{t('HOW BIG IT WAS', '送ったものの大きさ')}</div>
      <div data-testid="udp-size-bytes">
        {t(
          `Data ${payloadBytes} B + UDP header 8 B + IP header 20 B = one IP packet of ${size.ipBytes} B`,
          `中身 ${payloadBytes} バイト ＋ UDP ヘッダ 8 バイト ＋ IP ヘッダ 20 バイト ＝ IP パケット ${size.ipBytes} バイト`,
        )}
      </div>
      <div data-testid="udp-size-pieces" style={{ fontWeight: 700, marginTop: 4 }}>
        {pieces > 1
          ? t(`Split into ${pieces} pieces on the way.`, `途中で ${pieces} 個に分割されました。`)
          : size.overEthernetMtu
            ? // What a real network does comes first; "not split" alone, above
              // a paragraph about three fragments, read as a contradiction.
              t(
                `A real network would send this in ${real.length} pieces. This screen did not split it: it arrived as one packet.`,
                `本物のネットワークなら、${real.length} 個に分けて送る大きさです。この画面では分けずに、1 個のまま届きました。`,
              )
            : t(
                'Not split: it arrived as one packet (1 piece).',
                '分割なし：1 個のパケットのまま届きました。',
              )}
      </div>
      <div
        data-testid="udp-size-explanation"
        style={{ color: 'var(--netlab-text-secondary)', marginTop: 6 }}
      >
        {!size.overEthernetMtu
          ? t(
              `${size.ipBytes} B is within the usual 1500-byte MTU, so a real network also sends it in one piece.`,
              `${size.ipBytes} バイトはふつうの MTU（1500 バイト）以内なので、本物のネットワークでも 1 個のまま送られます。`,
            )
          : pieces > 1
            ? t(
                `${size.ipBytes} B is over the link's MTU, so the packet was cut into smaller IP fragments; the receiver puts them back together.`,
                `${size.ipBytes} バイトはリンクの MTU を超えているので、小さな IP フラグメントに切り分けられました。受け取った側で元に戻します。`,
              )
            : t(
                `${size.ipBytes} B is over the usual 1500-byte MTU. A real computer would split the ${size.udpBytes}-byte datagram into ${real.length} IP fragments of ${real.join(' + ')} bytes, and the server would put them back together. This screen does not split it because here only a router splits packets, and this network has no router and no MTU set on its links. To watch splitting happen, open the "MTU & Fragmentation" lesson.`,
                `${size.ipBytes} バイトはふつうの MTU（1500 バイト）を超えています。本物のパソコンなら、${size.udpBytes} バイトの UDP データグラムを ${real.join(' ＋ ')} バイトの ${real.length} 個の IP フラグメントに分けて送り、サーバ側で元に戻します。この画面で分けないのは、ここでパケットを分割するのがルータだけだからです。この図にはルータがなく、リンクに MTU も設定していません。分割が実際に起きる様子は「MTU と分割」のレッスンで見られます。`,
              )}
      </div>
    </div>
  );
}

/** Before the large send: how many pieces? (REQ-615) */
function PiecesQuestion({ onGuess }: { onGuess: (guess: number) => void }) {
  const t = useT();
  const size = describeUdpSize(LARGE_PAYLOAD_BYTES);
  return (
    <div data-testid="udp-pieces-question" style={{ ...LESSON_CARD, ...DETAIL_STYLE }}>
      <div style={{ fontWeight: 700 }}>
        {t(
          `Predict first: ${LARGE_PAYLOAD_BYTES} B of data makes an IP packet of ${size.ipBytes} B, and the link carries at most ${ETHERNET_MTU} B in one packet. Into how many pieces will the Client cut it?`,
          `先に予想：中身 ${LARGE_PAYLOAD_BYTES} バイトは ${size.ipBytes} バイトの IP パケットになります。リンクが 1 個で運べるのは最大 ${ETHERNET_MTU} バイトです。Client は何個に分けるでしょう？`,
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {[1, 2, 3, 4].map((guess) => (
          <button
            key={guess}
            type="button"
            data-testid={`udp-pieces-guess-${guess}`}
            onClick={() => onGuess(guess)}
            style={{ ...SECONDARY_BUTTON_STYLE, minWidth: 44, minHeight: 44 }}
          >
            {guess}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The pieces the large datagram went in, and whether the guess was right (REQ-615). */
function UdpFragmentsResult({ guess }: { guess: number }) {
  const t = useT();
  const rows = udpFragmentRows(LARGE_PAYLOAD_BYTES);
  const size = describeUdpSize(LARGE_PAYLOAD_BYTES);
  const right = guess === rows.length;
  return (
    <div
      data-testid="udp-fragments"
      data-pieces={rows.length}
      style={{ ...LESSON_CARD, ...DETAIL_STYLE, fontSize: 12 }}
    >
      <div style={LESSON_LABEL}>{t('HOW IT WAS CUT', 'どう分けたか')}</div>
      <div
        data-testid="udp-pieces-verdict"
        data-correct={right ? 'true' : 'false'}
        style={{ fontWeight: 700, fontSize: 13 }}
      >
        {right
          ? t(`✓ Right: ${rows.length} pieces.`, `✓ 正解：${rows.length} 個です。`)
          : t(
              `✗ You said ${guess}; it took ${rows.length} pieces.`,
              `✗ 予想は ${guess} 個。実際は ${rows.length} 個です。`,
            )}
      </div>
      <div style={{ marginTop: 4 }}>
        {t(
          `Each piece carries at most ${ETHERNET_MTU - IP_HEADER_BYTES} B of the ${size.udpBytes}-byte UDP datagram (${ETHERNET_MTU} B less its own 20-byte IP header, rounded down to a multiple of 8). The offset says where the piece belongs, counted in 8-byte units; MF=1 means "more pieces follow".`,
          `1 個が運べるのは、${size.udpBytes} バイトの UDP データグラムのうち最大 ${ETHERNET_MTU - IP_HEADER_BYTES} バイトです（${ETHERNET_MTU} バイトから自分の IP ヘッダ 20 バイトを引き、8 の倍数に切り下げた大きさ）。オフセットはその部分が元のどこに入るかを 8 バイト単位で表し、MF=1 は「まだ続きがある」という意味です。`,
        )}
      </div>
      <ol style={{ margin: '6px 0 0', paddingLeft: 20, fontFamily: 'monospace' }}>
        {rows.map((row, index) => (
          <li key={row.offsetUnits} data-testid={`udp-fragment-${index + 1}`}>
            {t(
              `offset ${row.offsetUnits} (×8 = ${row.offsetBytes} B) · MF=${row.mf ? 1 : 0} · total length ${row.totalLength} B · data ${row.dataBytes} B`,
              `オフセット ${row.offsetUnits}（×8 ＝ ${row.offsetBytes} バイト）・MF=${row.mf ? 1 : 0}・全長 ${row.totalLength} バイト・データ ${row.dataBytes} バイト`,
            )}
          </li>
        ))}
      </ol>
      <div
        data-testid="udp-fragments-note"
        style={{ color: 'var(--netlab-text-secondary)', marginTop: 6 }}
      >
        {t(
          `The Server keeps the pieces that share one identification and joins them once the piece with MF=0 has come and none is missing: ${rows.map((row) => row.dataBytes).join(' + ')} = ${size.udpBytes} B. In this simulator only a router cuts packets, so the lesson cut this one as the Client's IP layer would and sent the pieces one after another; the simulator does not keep pieces from one send to the next, so each piece's last step reads "reassembly pending".`,
          `Server は同じ識別番号の部分をためておき、MF=0 の部分が届いて欠けがなければ元に戻します：${rows.map((row) => row.dataBytes).join(' ＋ ')} ＝ ${size.udpBytes} バイト。このシミュレーターでパケットを分けるのはルータだけなので、このレッスンが Client の IP 層と同じように分けて、部分を順に送りました。シミュレーターは送信をまたいで部分をためないので、どの部分も最後のステップは「reassembly pending」と出ます。`,
        )}
      </div>
    </div>
  );
}
