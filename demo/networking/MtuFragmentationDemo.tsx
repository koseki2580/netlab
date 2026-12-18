import { useMemo, useState } from 'react';
import type { PacketTrace } from '../../src/types/simulation';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { LessonCanvas, LessonNote, LessonPanel, LessonSplit } from '../components/LessonPanel';
import DemoShell from '../DemoShell';
import { readDemoEmbedParams } from '../embedParams';
import { useT } from '../localeContext';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  lessonChoice,
} from '../components/lessonStyles';
import { pathMtuOf, readFragNeeded } from './pmtud';
import { LessonChallenges } from '../components/LessonChallenges';
import { diagramNoteRules } from '../course/courseDiagram';
import type { DiagramNote } from '../course/courseSteps';
import {
  MTU_HOST_LINK_BYTES,
  MTU_PING_MAX_DATA_BYTES,
  MTU_PING_PAYLOAD_BYTES,
  type MtuPingOutcome,
  mtuFragmentationChallenges,
  mtuLessonActions,
  mtuLessonTopology,
  mtuObservation,
} from './mtuFragmentationChallenges';

const PING_PAYLOAD_BYTES = MTU_PING_PAYLOAD_BYTES;
const ICMP_HEADER_BYTES = 8;
const IP_HEADER_BYTES = 20;

/**
 * The sum behind the fragment count: what has to be carried, how much one
 * fragment holds at this MTU, and how many that makes. `mtu` and `fragments`
 * come from the trace; when the sum does not reproduce the trace's count —
 * or nothing was fragmented — there is nothing honest to show, so it is null.
 */
export function fragmentWorking(
  dataBytes: number,
  mtu: number | undefined,
  fragments: number,
  t: (en: string, ja: string) => string,
): string | null {
  if (mtu === undefined || fragments === 0) return null;
  const total = dataBytes + ICMP_HEADER_BYTES;
  // Fragment offsets count in 8-byte units, so every fragment but the last
  // carries a multiple of 8 bytes.
  const perFragment = Math.floor((mtu - IP_HEADER_BYTES) / 8) * 8;
  if (perFragment <= 0) return null;
  const full = Math.floor(total / perFragment);
  const rest = total - full * perFragment;
  if (full + (rest > 0 ? 1 : 0) !== fragments) return null;
  const sum = `${total} = ${full} × ${perFragment}${rest > 0 ? ` + ${rest}` : ''}`;
  return t(
    `${total} bytes to carry (${dataBytes} data + ${ICMP_HEADER_BYTES} ICMP header); each fragment carries ${perFragment} (MTU ${mtu} − ${IP_HEADER_BYTES} IP header, rounded down to a multiple of 8); ${sum}, so ${fragments} fragments`,
    `運ぶのは ${total} バイト (データ ${dataBytes} + ICMP ヘッダ ${ICMP_HEADER_BYTES})。断片 1 つが運べるのは ${perFragment} バイト (MTU ${mtu} − IP ヘッダ ${IP_HEADER_BYTES} を 8 の倍数に切り捨て)。${sum} なので、断片は ${fragments} 個`,
  );
}

/** Bytes of payload each fragment but the last carries at `mtu` (RFC 791: a multiple of 8). */
export function bytesPerFragment(mtu: number): number {
  return Math.floor((mtu - IP_HEADER_BYTES) / 8) * 8;
}

/**
 * The byte offsets offered for "where does fragment 2 start?" (REQ-618): the
 * answer, the MTU itself (forgetting the IP header) and the MTU less the
 * header before rounding, or one 8-byte unit less, in ascending order.
 */
export function offsetChoices(mtu: number): number[] {
  const per = bytesPerFragment(mtu);
  return [...new Set([mtu, mtu - IP_HEADER_BYTES, per, per - 8])]
    .filter((bytes) => bytes > 0)
    .sort((a, b) => a - b);
}

/** The fragment counts offered for the prediction (REQ-618). */
export const COUNT_CHOICES = [1, 2, 3, 4, 5] as const;

/** What the learner predicted before a ping, and for which settings. */
interface MtuPrediction {
  readonly count: number | null;
  readonly offset: number | null;
  /** The ping it is about: the press count when it was sent. */
  readonly press: number;
}

/** What the trace notes say, read from the hops played so far (REQ-496). */
export interface TraceNotesSoFar {
  /** Fragments R1 has sent out so far. */
  readonly fragments: number;
  /** How many fragments the packet is split into, once the first is sent. */
  readonly fragmentTotal: number | null;
  /** Fragments that have reached Host B so far. */
  readonly arrived: number;
  /** The fragments Host B put back together, once it has. */
  readonly reassembled: number | null;
  /** The MTU R1 reported when it refused a DF packet, once it has. */
  readonly fragNeededMtu: number | null;
  /** Every hop has been played. */
  readonly finished: boolean;
}

/** The notes after the first `played` hops of `trace`. */
export function traceNotesSoFar(trace: PacketTrace, played: number): TraceNotesSoFar {
  const hops = trace.hops.slice(0, Math.max(0, played));
  const fragments = hops.filter((hop) => hop.action === 'fragment');
  const done = hops.find((hop) => hop.action === 'reassembly-complete');
  const arrivals = hops.filter(
    (hop) => hop.action === 'reassembly-pending' || hop.action === 'reassembly-complete',
  );
  return {
    fragments: fragments.length,
    fragmentTotal: fragments[0]?.fragmentCount ?? null,
    arrived: arrivals.length,
    reassembled: done ? (done.fragmentCount ?? fragments.length) : null,
    fragNeededMtu: hops.find((hop) => hop.reason === 'fragmentation-needed')?.nextHopMtu ?? null,
    finished: played >= trace.hops.length,
  };
}

// The slider runs from 300 in 8-byte steps, so it can hold 604 but not the
// scenario's 600: opening at 600 put the thumb on 604 while the label said 600.
const TUNNEL_MTU_MIN = 300;
const TUNNEL_MTU_STEP = 8;
const LESSON_DEFAULT_TUNNEL_MTU = 604;

/** Hop by hop, a little quicker than the engine's default: a 1200-byte ping has 17 hops. */
const PLAY_INTERVAL_MS = 350;

const CANVAS_SCOPE = '[data-testid="netlab-canvas"]';

/** Each link's MTU, drawn beside the routers the links leave from (REQ-497). */
function linkMtuNotes(tunnelMtu: number, tunnel: string): DiagramNote[] {
  return [
    { nodeId: 'router-r1', place: 'below-left', text: `← MTU ${MTU_HOST_LINK_BYTES}` },
    { nodeId: 'router-r1', place: 'below-right', text: `MTU ${tunnelMtu} (${tunnel}) →` },
    { nodeId: 'router-r2', place: 'below-right', text: `MTU ${MTU_HOST_LINK_BYTES} →` },
  ];
}

const NOTICE_STYLE: React.CSSProperties = {
  marginTop: 10,
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--netlab-accent-orange)',
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 12,
  lineHeight: 1.6,
};

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  display: 'flex',
  flexDirection: 'column',
};

export default function MtuFragmentationDemo() {
  const [tunnelMtu, setTunnelMtu] = useState(LESSON_DEFAULT_TUNNEL_MTU);
  const topology = useMemo(() => mtuLessonTopology(tunnelMtu), [tunnelMtu]);
  const params = new URLSearchParams(window.location.search);
  const sandboxIntroId = params.get('intro') ?? null;
  const tutorialId = sandboxIntroId ? null : (params.get('tutorial') ?? null);
  const sandboxEnabled = params.get('sandbox') === '1';
  const { embedded, embedMode, parentOrigin } = readDemoEmbedParams();
  const tutorialProps = tutorialId ? { tutorialId } : {};

  return (
    <DemoShell
      title="MTU & IPv4 Fragmentation"
      desc="Watch a low-MTU routed hop fragment oversized IPv4 packets or return ICMP Fragmentation Needed."
      embedded={embedded}
    >
      <NetlabProvider
        topology={topology}
        sandboxEnabled={sandboxEnabled}
        {...(sandboxEnabled ? { sandboxControlMode: 'sandbox-owns' as const } : {})}
        {...(embedMode !== undefined ? { embedMode } : {})}
        {...(parentOrigin !== undefined ? { parentOrigin } : {})}
        {...(sandboxEnabled && sandboxIntroId ? { sandboxIntroId } : {})}
        {...tutorialProps}
      >
        {/* The main-thread engine: path MTU discovery reads the sender's path-MTU cache. */}
        <SimulationProvider useMainThread>
          <FragmentationDemoInner tunnelMtu={tunnelMtu} onTunnelMtuChange={setTunnelMtu} />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}

function FragmentationDemoInner({
  tunnelMtu,
  onTunnelMtuChange,
}: {
  tunnelMtu: number;
  onTunnelMtuChange: (value: number) => void;
}) {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state, isRecomputing } = useSimulation();
  const activeTrace = state.currentTraceId
    ? (state.traces.find((trace) => trace.packetId === state.currentTraceId) ?? null)
    : null;
  const fragmentHops = activeTrace?.hops.filter((hop) => hop.action === 'fragment') ?? [];
  const [dfEnabled, setDfEnabled] = useState(false);
  const [dataBytes, setDataBytes] = useState(PING_PAYLOAD_BYTES);
  /** The last data size typed was above what Host A's own link carries (REQ-498). */
  const [clamped, setClamped] = useState(false);
  /** The last press was refused by Host A itself (REQ-495). */
  const [refusal, setRefusal] = useState<Extract<MtuPingOutcome, { kind: 'refused' }> | null>(null);
  /** Counts presses: each folds the challenge explanations of earlier pings (REQ-499). */
  const [presses, setPresses] = useState(0);
  /** The prediction being made for the next ping, and the one the last ping was sent with (REQ-618). */
  const [guess, setGuess] = useState<{ count: number | null; offset: number | null }>({
    count: null,
    offset: null,
  });
  const [predicted, setPredicted] = useState<MtuPrediction | null>(null);
  /** Bumped when Host A forgets its path MTU, which lives in the engine, so the panel reads it again. */
  const [, setForgotten] = useState(0);
  const observation = mtuObservation(state, topology, engine);
  // The notes read only the hops played so far (REQ-496).
  const notes = activeTrace
    ? traceNotesSoFar(
        activeTrace,
        state.status === 'done' ? activeTrace.hops.length : state.currentStep + 1,
      )
    : null;
  // The MTU is the one R1 fragmented to, read off the trace rather than the
  // slider: the slider can move after the ping was sent. The data size is the
  // one the ping on screen carried.
  const working = fragmentWorking(
    observation.sent?.dataBytes ?? PING_PAYLOAD_BYTES,
    fragmentHops[0]?.nextHopMtu,
    notes?.fragments ?? 0,
    t,
  );

  // The button sends again keeping what the devices learned. The same action
  // the challenge tests call.
  const actions = mtuLessonActions(engine, topology, sendPacket);
  const sendPing = async (bytes: number = dataBytes) => {
    setPresses((count) => count + 1);
    if (guess.count !== null || guess.offset !== null) {
      setPredicted({ ...guess, press: presses + 1 });
      setGuess({ count: null, offset: null });
    }
    const outcome = await actions.ping(dfEnabled, bytes);
    if (outcome.kind === 'refused') {
      setRefusal(outcome);
      return;
    }
    setRefusal(null);
    // Play it hop by hop, so the notes can follow it (REQ-496).
    if (outcome.kind === 'sent') engine.play(PLAY_INTERVAL_MS);
  };
  const forgetPathMtu = () => {
    actions.forgetPathMtu();
    setRefusal(null);
    setForgotten((count) => count + 1);
  };

  // The prediction is answered once the ping has played to its end (REQ-618):
  // the count from the trace, fragment 2's start from the MTU R1 split to.
  const choices = offsetChoices(tunnelMtu);
  const chosenOffset =
    guess.offset !== null && choices.includes(guess.offset) ? guess.offset : null;
  const answer =
    predicted && predicted.press === presses && notes?.finished
      ? {
          count: notes.fragments,
          secondAt:
            notes.fragments >= 2 && fragmentHops[0]?.nextHopMtu !== undefined
              ? bytesPerFragment(fragmentHops[0].nextHopMtu)
              : null,
        }
      : null;
  // A row chosen while the ping plays stops the playback there, so the Hop
  // Inspector keeps the learner's choice instead of following the cursor.
  const pauseOnRowChoice = (target: EventTarget) => {
    if (state.status !== 'running') return;
    if (target instanceof Element && target.closest('[data-testid="trace-hop"]')) engine.pause();
  };

  // Path MTU discovery: the newest "fragmentation needed" answer the simulator
  // recorded, and the path MTU Host A has learned from it.
  const hostBIp = topology.nodes.find((node) => node.id === 'host-b')?.data.ip;
  const fragNeeded =
    [...state.traces]
      .reverse()
      .map(readFragNeeded)
      .find((answer) => answer !== null) ?? null;
  const pathMtu = typeof hostBIp === 'string' ? pathMtuOf(engine, hostBIp) : null;

  return (
    // Side by side on a wide screen. On a narrow one the panel alone is wider
    // than the screen, so the lesson becomes one scrolling column: what the
    // lesson is about, the canvas, then the panel.
    <LessonSplit>
      <LessonCanvas
        canvas={
          <>
            <style>
              {diagramNoteRules(
                linkMtuNotes(tunnelMtu, t('tunnel', 'トンネル')),
                CANVAS_SCOPE,
              ).join('\n')}
            </style>
            <NetlabCanvas />
          </>
        }
      >
        <LessonNote
          data-testid="mtu-brief"
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            maxWidth: 360,
            borderRadius: 10,
            border: '1px solid rgba(148, 163, 184, 0.2)',
            padding: '10px 12px',
            background: 'color-mix(in srgb, var(--netlab-bg-primary) 90%, transparent)',
            color: 'var(--netlab-text-primary)',
            fontFamily: 'monospace',
            fontSize: 11,
            lineHeight: 1.5,
            backdropFilter: 'blur(8px)',
          }}
        >
          <div style={{ color: 'var(--netlab-text-primary)', fontWeight: 700, marginBottom: 4 }}>
            {t('MTU & Fragmentation', 'MTU と分割')}
          </div>
          <div>
            {t(
              'Host A sends toward Host B across a low-MTU tunnel. R1 fragments on egress when DF is clear, or drops and emits ICMP Fragmentation Needed when DF is set.',
              'Host A は MTU の小さいトンネルを通って Host B へ送ります。DF が立っていなければ R1 は出口で分割し、DF が立っていれば破棄して ICMP Fragmentation Needed を返します。',
            )}
          </div>
          <div style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Before you ping, predict in the panel how R1 will split the packet.',
              'ping の前に、R1 がパケットをどう分けるかをパネルで予想してください。',
            )}
          </div>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel defaultWidth={460} maxWidth={760} style={PANEL_STYLE}>
        <div
          style={{
            padding: 12,
            display: 'grid',
            gap: 12,
            borderBottom: '1px solid var(--netlab-bg-surface)',
          }}
        >
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('Controls', '操作')}</div>
            <label
              style={{
                display: 'grid',
                gap: 6,
                color: 'var(--netlab-text-primary)',
                fontFamily: 'monospace',
                fontSize: 12,
              }}
            >
              <span data-testid="mtu-tunnel-value">
                {t(`Tunnel MTU: ${tunnelMtu} bytes`, `トンネル MTU: ${tunnelMtu} バイト`)}
              </span>
              <input
                data-testid="mtu-tunnel-slider"
                type="range"
                min={TUNNEL_MTU_MIN}
                max={1500}
                step={TUNNEL_MTU_STEP}
                value={tunnelMtu}
                onChange={(event) => onTunnelMtuChange(Number.parseInt(event.target.value, 10))}
              />
            </label>
            <div
              data-testid="mtu-link-mtus"
              style={{
                color: 'var(--netlab-text-secondary)',
                fontFamily: 'monospace',
                fontSize: 12,
                marginTop: 6,
                lineHeight: 1.6,
              }}
            >
              {t(
                `Links: Host A – R1 MTU ${MTU_HOST_LINK_BYTES} · R1 – R2 (tunnel) MTU ${tunnelMtu} · R2 – Host B MTU ${MTU_HOST_LINK_BYTES}`,
                `リンク: Host A – R1 は MTU ${MTU_HOST_LINK_BYTES} · R1 – R2 (トンネル) は MTU ${tunnelMtu} · R2 – Host B は MTU ${MTU_HOST_LINK_BYTES}`,
              )}
            </div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--netlab-text-primary)',
                fontFamily: 'monospace',
                fontSize: 12,
                marginTop: 10,
                marginBottom: 10,
              }}
            >
              <input
                type="checkbox"
                data-testid="mtu-df-toggle"
                checked={dfEnabled}
                onChange={(event) => {
                  setDfEnabled(event.target.checked);
                  setRefusal(null);
                }}
              />
              {t('Set DF bit on ICMP echo from A', 'A からの ICMP エコーに DF ビットを立てる')}
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--netlab-text-primary)',
                fontFamily: 'monospace',
                fontSize: 12,
                marginBottom: 10,
              }}
            >
              {t('ICMP data (bytes):', 'ICMP のデータ部 (バイト):')}
              <input
                type="number"
                data-testid="mtu-ping-bytes"
                min={0}
                max={MTU_PING_MAX_DATA_BYTES}
                step={1}
                value={dataBytes}
                style={{ width: 80, fontFamily: 'monospace' }}
                onChange={(event) => {
                  const value = Number.parseInt(event.target.value, 10);
                  if (Number.isNaN(value)) return;
                  setClamped(value > MTU_PING_MAX_DATA_BYTES);
                  // The refusal was about the size it named, not this one.
                  setRefusal(null);
                  setDataBytes(Math.min(MTU_PING_MAX_DATA_BYTES, Math.max(0, value)));
                }}
              />
            </label>
            {clamped ? (
              <div
                data-testid="mtu-ping-bytes-clamped"
                role="status"
                style={{
                  color: 'var(--netlab-text-secondary)',
                  fontFamily: 'monospace',
                  fontSize: 12,
                  lineHeight: 1.6,
                  marginBottom: 10,
                }}
              >
                {t(
                  `Held at ${MTU_PING_MAX_DATA_BYTES}: Host A's own link has an MTU of ${MTU_HOST_LINK_BYTES} bytes, so one ping carries at most ${MTU_HOST_LINK_BYTES} − ${IP_HEADER_BYTES} IP − ${ICMP_HEADER_BYTES} ICMP = ${MTU_PING_MAX_DATA_BYTES} bytes of data.`,
                  `${MTU_PING_MAX_DATA_BYTES} で止めました。Host A 自身のリンクの MTU は ${MTU_HOST_LINK_BYTES} バイトなので、1 つの ping が運べるデータは ${MTU_HOST_LINK_BYTES} − IP ${IP_HEADER_BYTES} − ICMP ${ICMP_HEADER_BYTES} = ${MTU_PING_MAX_DATA_BYTES} バイトまでです。`,
                )}
              </div>
            ) : null}
            <MtuPredict
              tunnelMtu={tunnelMtu}
              dataBytes={dataBytes}
              choices={choices}
              count={guess.count}
              offset={chosenOffset}
              onCount={(count) => setGuess((previous) => ({ ...previous, count }))}
              onOffset={(offset) => setGuess((previous) => ({ ...previous, offset }))}
            />
            <button
              type="button"
              data-testid="demo-primary-action"
              style={LESSON_TEAL_BUTTON}
              disabled={isRecomputing}
              onClick={() => void sendPing()}
            >
              {t(
                `ping A → B (${dataBytes}-byte payload)`,
                `A から B へ ping (ペイロード ${dataBytes} バイト)`,
              )}
            </button>
            {predicted && answer ? (
              <MtuPredictResult predicted={predicted} answer={answer} />
            ) : null}
            {refusal ? (
              <div data-testid="mtu-local-refusal" role="status" style={NOTICE_STYLE}>
                <div>
                  {t(
                    `Host A refused this ping before it left: message too long. With DF set it would be ${refusal.ipBytes} bytes (${refusal.dataBytes} data + ${ICMP_HEADER_BYTES + IP_HEADER_BYTES} headers), and Host A's path MTU to Host B is ${refusal.pathMtu}. Nothing was sent; the diagram still shows your previous ping. Shrink it to fit, or press “Forget the path MTU” below so the next DF ping goes to R1 again.`,
                    `Host A はこの ping を送り出す前に断りました: message too long。DF 付きだと ${refusal.ipBytes} バイト (データ ${refusal.dataBytes} + ヘッダ ${ICMP_HEADER_BYTES + IP_HEADER_BYTES}) になり、Host A が覚えた Host B への Path MTU は ${refusal.pathMtu} です。何も送られていません。図は前の ping のままです。収まる大きさに縮めるか、下の「Path MTU を忘れる」を押すと、次の DF 付き ping はまた R1 まで届きます。`,
                  )}
                </div>
                <button
                  type="button"
                  data-testid="mtu-shrink-to-fit"
                  style={{ ...LESSON_TEAL_BUTTON, marginTop: 8 }}
                  disabled={isRecomputing}
                  onClick={() => {
                    setDataBytes(refusal.fitDataBytes);
                    setClamped(false);
                    void sendPing(refusal.fitDataBytes);
                  }}
                >
                  {t(
                    `Shrink to fit: send ${refusal.fitDataBytes} bytes of data`,
                    `収まる大きさに縮める: データ ${refusal.fitDataBytes} バイトで送る`,
                  )}
                </button>
              </div>
            ) : null}
          </div>
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('Trace Notes', 'トレースのメモ')}</div>
            <div
              data-testid="mtu-trace-notes"
              style={{
                color: 'var(--netlab-text-primary)',
                fontFamily: 'monospace',
                fontSize: 12,
                display: 'grid',
                gap: 6,
              }}
            >
              {/* One `fragment` hop per fragment R1 emits, so this is the count of fragments so far. */}
              <div>
                {notes && !notes.finished
                  ? t(
                      `Fragments: ${notes.fragments} so far`,
                      `断片の数: いまのところ ${notes.fragments}`,
                    )
                  : t(`Fragments: ${notes?.fragments ?? 0}`, `断片の数: ${notes?.fragments ?? 0}`)}
              </div>
              <div>
                {t('Reassembly:', '再組み立て:')}{' '}
                {!notes
                  ? t('not needed', '不要')
                  : notes.reassembled !== null
                    ? t(
                        `complete (${notes.reassembled} fragments)`,
                        `完了 (断片 ${notes.reassembled} 個)`,
                      )
                    : notes.fragmentTotal !== null
                      ? notes.finished
                        ? t('not completed', '未完了')
                        : t(
                            `pending (${notes.arrived}/${notes.fragmentTotal} arrived)`,
                            `途中 (${notes.fragmentTotal} 個中 ${notes.arrived} 個到着)`,
                          )
                      : notes.finished
                        ? t('not needed', '不要')
                        : t('nothing to reassemble yet', 'まだ再組み立てするものはありません')}
              </div>
              <div>
                {t('Frag-Needed ICMP:', 'Frag-Needed の ICMP:')}{' '}
                {notes?.fragNeededMtu != null
                  ? t(
                      `yes (next-hop MTU ${notes.fragNeededMtu})`,
                      `あり (次ホップの MTU ${notes.fragNeededMtu})`,
                    )
                  : notes && !notes.finished
                    ? t('none yet', 'まだなし')
                    : t('no', 'なし')}
              </div>
              {working ? (
                <div
                  data-testid="mtu-fragment-working"
                  style={{ color: 'var(--netlab-text-secondary)', lineHeight: 1.6 }}
                >
                  {working}
                </div>
              ) : null}
            </div>
          </div>
          <div style={LESSON_CARD} data-testid="mtu-pmtud">
            <div style={LESSON_LABEL}>
              {t('Path MTU Discovery (RFC 1191)', 'Path MTU Discovery (RFC 1191)')}
            </div>
            <div
              style={{
                color: 'var(--netlab-text-primary)',
                fontFamily: 'monospace',
                fontSize: 12,
                display: 'grid',
                gap: 6,
                lineHeight: 1.6,
              }}
            >
              <div style={{ color: 'var(--netlab-text-secondary)' }}>
                {t(
                  'A sender that sets DF never has its packets split. When one does not fit, the router before the narrow cable throws it away and answers with ICMP "fragmentation needed" (type 3, code 4) carrying that cable\'s MTU. Host A remembers it as its path MTU to Host B, and from then on refuses to send a DF packet bigger than that ("message too long"). A packet without DF it sends as before, and R1 splits it; a real stack such as Linux usually splits such a packet itself, at the source, which this lesson does not show.',
                  'DF を立てた送信元のパケットは分割されません。収まらないパケットは、細いケーブルの手前のルータが破棄し、そのケーブルの MTU を載せた ICMP「fragmentation needed」(type 3, code 4) を返します。Host A はそれを Host B への Path MTU として覚え、以後はそれより大きい DF 付きのパケットを送らずに断ります (「message too long」)。DF のないパケットはこれまでどおり送り、R1 が分割します。Linux などの実際の OS はふつう、このようなパケットを送信元で自分で分割しますが、このレッスンではそこまでは扱いません。',
                )}
              </div>
              <div data-testid="mtu-pmtud-answer">
                {fragNeeded
                  ? t(
                      `${fragNeeded.routerLabel} answered "fragmentation needed" with MTU ${fragNeeded.reportedMtu}`,
                      `${fragNeeded.routerLabel} が「fragmentation needed」を MTU ${fragNeeded.reportedMtu} 付きで返しました`,
                    )
                  : t(
                      'No "fragmentation needed" yet',
                      '「fragmentation needed」はまだ届いていません',
                    )}
              </div>
              <div data-testid="mtu-pmtud-path-mtu">
                {pathMtu !== null
                  ? t(
                      `Host A's path MTU to Host B: ${pathMtu} bytes`,
                      `Host A が覚えた Host B への Path MTU: ${pathMtu} バイト`,
                    )
                  : t(
                      "Host A's path MTU to Host B: not learned yet",
                      'Host A が覚えた Host B への Path MTU: まだありません',
                    )}
              </div>
              {pathMtu !== null ? (
                <button
                  type="button"
                  data-testid="mtu-forget-path-mtu"
                  style={{ ...LESSON_TEAL_BUTTON, justifySelf: 'start' }}
                  onClick={forgetPathMtu}
                >
                  {t(
                    'Forget the path MTU (as Host A does when it ages out)',
                    'Path MTU を忘れる (期限が切れたときの Host A と同じ)',
                  )}
                </button>
              ) : null}
            </div>
          </div>
          {/* Goals from the start; each is reached only by the trace of the last ping. */}
          <LessonChallenges
            lessonId="mtu-fragmentation"
            challenges={mtuFragmentationChallenges(observation)}
            foldOn={presses}
          />
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>
              {t('Why You See Multiple Packets', 'パケットが複数に見える理由')}
            </div>
            <div
              style={{
                color: 'var(--netlab-text-secondary)',
                fontFamily: 'monospace',
                fontSize: 12,
                lineHeight: 1.6,
              }}
            >
              {t(
                "R1's egress link to R2 has a finite MTU. With DF disabled, the packet is split into RFC 791 fragments. Host B reassembles them before the echo reaches the destination stack. With DF enabled, R1 keeps the packet intact and returns ICMP type 3 code 4 instead.",
                'R1 から R2 への出口のリンクには MTU の上限があります。DF が無効なら、パケットは RFC 791 に従った断片に分割されます。Host B は、エコーが宛先のプロトコルスタックに届く前に断片を再組み立てします。DF が有効なら、R1 はパケットを分割せず、代わりに ICMP type 3 code 4 を返します。',
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'grid',
            gridTemplateRows: 'auto minmax(220px, 0.9fr) minmax(220px, 1.1fr)',
          }}
        >
          <div style={{ padding: 12, borderBottom: '1px solid var(--netlab-bg-surface)' }}>
            <TraceSummary holdUnreached />
          </div>
          <div
            style={{ minHeight: 0, borderBottom: '1px solid var(--netlab-bg-surface)' }}
            onClickCapture={(event) => pauseOnRowChoice(event.target)}
            onKeyDownCapture={(event) => {
              if (event.key === 'Enter' || event.key === ' ') pauseOnRowChoice(event.target);
            }}
          >
            <PacketTimeline holdUnreached />
          </div>
          <div style={{ minHeight: 0 }}>
            <HopInspector holdUnreached />
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

/** "How many fragments, and where does fragment 2 start?" asked before the ping (REQ-618). */
function MtuPredict({
  tunnelMtu,
  dataBytes,
  choices,
  count,
  offset,
  onCount,
  onOffset,
}: {
  tunnelMtu: number;
  dataBytes: number;
  choices: readonly number[];
  count: number | null;
  offset: number | null;
  onCount: (count: number) => void;
  onOffset: (offset: number) => void;
}) {
  const t = useT();
  const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 };
  const choice = (chosen: boolean): React.CSSProperties => ({
    ...lessonChoice(chosen),
    width: 'auto',
    minWidth: 44,
    padding: '6px 10px',
  });
  return (
    <div
      data-testid="mtu-predict"
      style={{
        color: 'var(--netlab-text-primary)',
        fontFamily: 'monospace',
        fontSize: 12,
        lineHeight: 1.6,
        marginBottom: 10,
      }}
    >
      <div style={{ fontWeight: 700 }}>
        {t(
          `Predict first (optional): tunnel MTU ${tunnelMtu}, ${dataBytes} bytes of ICMP data. How many fragments will R1 send, and at which byte of the payload (ICMP header + data) does fragment 2 start?`,
          `まず予想（任意）：トンネル MTU ${tunnelMtu}、ICMP のデータ ${dataBytes} バイト。R1 が送る断片はいくつ？ 断片 2 はペイロード（ICMP ヘッダ + データ）の何バイト目から始まる？`,
        )}
      </div>
      <div role="radiogroup" aria-label={t('Fragments', '断片の数')} style={row}>
        {COUNT_CHOICES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={count === n}
            data-testid={`mtu-predict-count-${n}`}
            onClick={() => onCount(n)}
            style={choice(count === n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div
        role="radiogroup"
        aria-label={t('Fragment 2 starts at byte', '断片 2 の開始バイト')}
        style={row}
      >
        {choices.map((bytes) => (
          <button
            key={bytes}
            type="button"
            role="radio"
            aria-checked={offset === bytes}
            data-testid={`mtu-predict-offset-${bytes}`}
            onClick={() => onOffset(bytes)}
            style={choice(offset === bytes)}
          >
            {t(`byte ${bytes}`, `${bytes} バイト目`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The prediction against what the ping did, once it has played to its end (REQ-618). */
function MtuPredictResult({
  predicted,
  answer,
}: {
  predicted: MtuPrediction;
  answer: { count: number; secondAt: number | null };
}) {
  const t = useT();
  const rightCount = predicted.count === answer.count;
  const rightOffset = answer.secondAt !== null && predicted.offset === answer.secondAt;
  const mark = (asked: number | null, right: boolean) =>
    asked === null
      ? ''
      : right
        ? t(' ✓ as you predicted', ' ✓ 予想どおり')
        : t(` ✗ you said ${asked}`, ` ✗ 予想は ${asked}`);
  return (
    <div
      data-testid="mtu-predict-result"
      data-right-count={String(rightCount)}
      data-right-offset={String(rightOffset)}
      role="status"
      style={{ ...NOTICE_STYLE, borderColor: 'var(--netlab-accent-cyan)' }}
    >
      <div>
        {t(`R1 sent ${answer.count} fragments.`, `R1 が送った断片は ${answer.count} 個。`)}
        {mark(predicted.count, rightCount)}
      </div>
      <div>
        {answer.secondAt !== null
          ? t(
              `Fragment 2 starts at byte ${answer.secondAt} of the payload: its Fragment Offset field holds ${answer.secondAt} ÷ 8 = offset ${answer.secondAt / 8}, because the offset counts 8-byte units.`,
              `断片 2 はペイロードの ${answer.secondAt} バイト目から始まります。オフセットは 8 バイト単位で数えるので、Fragment Offset 欄の値は ${answer.secondAt} ÷ 8 = ${answer.secondAt / 8} です。`,
            )
          : t('There is no fragment 2 this time.', '今回は断片 2 がありません。')}
        {answer.secondAt !== null ? mark(predicted.offset, rightOffset) : ''}
      </div>
      {answer.secondAt !== null ? (
        <div style={{ color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Choose the "fragment 2/…" row below to see these fields in the Hop Inspector.',
            '下の「fragment 2/…」の行を選ぶと、Hop Inspector でこれらの欄を確かめられます。',
          )}
        </div>
      ) : null}
    </div>
  );
}
