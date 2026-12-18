import { Fragment, useEffect, useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import {
  TcpCongestionPanel,
  type TcpSsthreshSample,
} from '../../src/components/simulation/TcpCongestionPanel';
import { TcpCongestionControl } from '../../src/layers/l4-transport/TcpCongestionControl';
import { DeterministicLossInjector } from '../../src/layers/l4-transport/TcpLossInjector';
import { tcpHandshake } from '../../src/scenarios';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../src/types/failure';
import type { InFlightPacket } from '../../src/types/packets';
import type { TcpCongestionEvent, TcpCongestionState } from '../../src/types/tcp-congestion';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { PredictAndSend } from '../networking/PredictAndSend';
import { PredictGate } from './PredictGate';
import { tcpCongestionChallenges } from '../networking/tcpCongestionChallenges';
import {
  CONGESTION_IW_SEGMENTS,
  CONGESTION_MSS as MSS,
  runCongestionTry,
  TRY_DEFAULTS,
  TRY_ROUNDS,
  TRY_SSTHRESH_OPTIONS,
  tryAnswer,
  type CongestionTryRound,
  type CongestionTrySettings,
} from './tcpCongestionTry';

const NO_EVENTS: readonly TcpCongestionEvent[] = [];
const CONN_ID = '10.0.0.10:12345-203.0.113.10:443';

export interface CongestionRun {
  readonly events: readonly TcpCongestionEvent[];
  /** ssthresh after each step that could change it; the events do not carry it. */
  readonly ssthreshByStep: readonly TcpSsthreshSample[];
  /** The sender's numbers around each step that sets ssthresh or deflates cwnd. */
  readonly working: readonly CongestionWorking[];
  /** The segments the network dropped, by sequence number. */
  readonly lost: readonly number[];
}

/** What the sender held just before a step, and what it held after. */
export interface CongestionWorking {
  readonly stepIndex: number;
  readonly kind: 'fast-retransmit' | 'deflate' | 'rto';
  readonly mss: number;
  readonly inflightBefore: number;
  readonly ssthreshBefore: number;
  readonly ssthresh: number;
  readonly cwnd: number;
}

/**
 * The arithmetic of one step, in the numbers the engine held. The rule is the
 * engine's own (`lossWindowThreshold`), RFC 5681 equation (4): half the flight
 * size, the bytes sent and not yet acknowledged, but never less than two
 * segments. cwnd is not part of it.
 */
export function congestionWorkingText(
  working: CongestionWorking,
  t: (en: string, ja: string) => string,
): string {
  const { mss, inflightBefore, ssthresh, cwnd } = working;
  if (working.kind === 'deflate') {
    return t(
      `The new ACK ends fast recovery: cwnd deflates to ssthresh = ${cwnd} B.`,
      `新しい ACK で高速リカバリが終わり、cwnd は ssthresh と同じ ${cwnd} B に戻ります。`,
    );
  }

  const half = Math.floor(inflightBefore / 2);
  const numbers = `max(${inflightBefore} ÷ 2, 2 × ${mss}) = max(${half}, ${2 * mss}) = ${ssthresh} B`;
  if (working.kind === 'fast-retransmit') {
    const window = `cwnd = ssthresh + 3 × MSS = ${ssthresh} + 3 × ${mss} = ${cwnd} B`;
    return t(
      `ssthresh = max(in flight ÷ 2, 2 × MSS) = ${numbers}. ${window}.`,
      `ssthresh = max(送信中 ÷ 2, 2 × MSS) = ${numbers}。${window}。`,
    );
  }

  const unchanged = working.ssthreshBefore === ssthresh;
  const window = `cwnd = 1 × MSS = ${cwnd} B`;
  return t(
    `ssthresh = max(in flight ÷ 2, 2 × MSS) = ${numbers}${unchanged ? ', so it does not change' : ''}. ${window}.`,
    `ssthresh = max(送信中 ÷ 2, 2 × MSS) = ${numbers}${unchanged ? ' で、変わりません' : ''}。${window}。`,
  );
}

/** One segment or ACK of the trace, as the diagram carries it (REQ-522). */
export interface CongestionWirePacket {
  readonly stepIndex: number;
  readonly from: 'client' | 'server';
  readonly kind: 'segment' | 'ack' | 'dup-ack' | 'fast-retransmit' | 'rto-resend';
  /** The segment's sequence number, or the ACK's acknowledgement number. */
  readonly number: number;
  /** Dropped on the way: it stops at the Router. */
  readonly lost: boolean;
}

/**
 * What goes on the wire at each step, in step order. The trace is logged in
 * the order the sender acted, which is not always step order (the step-6
 * burst is logged between the duplicate ACKs), so it is sorted by step.
 */
export function congestionWire(run: CongestionRun): CongestionWirePacket[] {
  const lost = new Set(run.lost);
  const ordered = [...run.events].sort((a, b) => a.stepIndex - b.stepIndex);
  return ordered.flatMap((event): CongestionWirePacket[] => {
    const at = { stepIndex: event.stepIndex, lost: false };
    switch (event.type) {
      case 'segment-sent':
        return [
          { ...at, from: 'client', kind: 'segment', number: event.seq, lost: lost.has(event.seq) },
        ];
      case 'ack-received':
        return [{ ...at, from: 'server', kind: 'ack', number: event.ackNo }];
      case 'dup-ack':
        return [{ ...at, from: 'server', kind: 'dup-ack', number: event.ackNo }];
      case 'fast-retransmit':
        return [{ ...at, from: 'client', kind: 'fast-retransmit', number: event.seq }];
      case 'rto-fire':
        return [{ ...at, from: 'client', kind: 'rto-resend', number: event.seq }];
      default:
        return [];
    }
  });
}

/** One packet of the wire, in words. */
export function congestionWireText(
  packet: CongestionWirePacket,
  t: (en: string, ja: string) => string,
): string {
  const step = t(`Step ${packet.stepIndex}: `, `ステップ ${packet.stepIndex}：`);
  const n = packet.number;
  switch (packet.kind) {
    case 'segment':
      return (
        step +
        t(`Client sends segment ${n}`, `Client がセグメント ${n} を送る`) +
        (packet.lost ? t(' — lost at the Router', ' — Router で失われる') : '')
      );
    case 'ack':
      return step + t(`Server sends ACK ${n}`, `Server が ACK ${n} を送る`);
    case 'dup-ack':
      return step + t(`Server sends a duplicate ACK ${n}`, `Server が重複 ACK ${n} を送る`);
    case 'fast-retransmit':
      return (
        step +
        t(
          `Client resends segment ${n} at once (fast retransmit)`,
          `Client がセグメント ${n} をすぐ送り直す（高速再送）`,
        )
      );
    case 'rto-resend':
      return (
        step +
        t(
          `The timer runs out; Client resends segment ${n}`,
          `タイマーが切れ、Client がセグメント ${n} を送り直す`,
        )
      );
  }
}

export function runCongestionScenario(): readonly TcpCongestionEvent[] {
  return runCongestionTrace().events;
}

export { CONGESTION_IW_SEGMENTS };

/** The rules the trace follows (RFC 5681 §3.1–3.2), shown before any step is chosen. */
function CongestionRules() {
  const t = useT();
  const rules: readonly [string, string][] = [
    [
      'Slow start: each ACK of new data adds up to one MSS to cwnd, so cwnd about doubles each round trip, until it reaches ssthresh.',
      'スロースタート：新しいデータの ACK が届くたびに cwnd が最大 1 MSS 増えます。1 往復ごとにほぼ 2 倍になり、ssthresh に達するまで続きます。',
    ],
    [
      'Congestion avoidance: above ssthresh, cwnd grows by about one MSS per round trip.',
      '輻輳回避：ssthresh を超えると、cwnd は 1 往復ごとに約 1 MSS ずつ増えます。',
    ],
    [
      'Three duplicate ACKs: the lost segment is sent again at once (fast retransmit); ssthresh becomes half of what is in flight, at least 2 MSS, and cwnd ssthresh + 3 MSS, falling back to ssthresh when new data is acknowledged.',
      '重複 ACK が 3 つ：失われたセグメントをすぐ送り直します（高速再送）。ssthresh は送信中の量の半分（最低 2 MSS）、cwnd は ssthresh + 3 MSS になり、新しいデータの ACK で ssthresh まで戻ります。',
    ],
    [
      'A timeout: ssthresh becomes half of what is in flight, at least 2 MSS, cwnd drops to 1 MSS, and slow start begins again.',
      'タイムアウト：ssthresh は送信中の量の半分（最低 2 MSS）、cwnd は 1 MSS に下がり、スロースタートからやり直します。',
    ],
  ];
  return (
    <ul
      data-testid="tcp-congestion-rules"
      style={{ margin: '0 0 12px', paddingLeft: 20, lineHeight: 1.6 }}
    >
      {rules.map(([en, ja]) => (
        <li key={en}>{t(en, ja)}</li>
      ))}
    </ul>
  );
}

export function runCongestionTrace(): CongestionRun {
  const control = new TcpCongestionControl({
    mss: MSS,
    // Two segments, so the window reaches 4000 before the four-segment burst
    // at steps 5–6; with one it was 3000 and the burst overran it.
    iwSegments: CONGESTION_IW_SEGMENTS,
    initialSsthresh: 4000,
  });
  const ssthreshByStep: TcpSsthreshSample[] = [{ stepIndex: 0, ssthresh: control.state.ssthresh }];
  const recordSsthresh = (stepIndex: number) =>
    ssthreshByStep.push({ stepIndex, ssthresh: control.state.ssthresh });
  const working: CongestionWorking[] = [];
  /** Run one step, and keep its numbers if it turned out to be a `kind` step. */
  const withWorking = (
    stepIndex: number,
    kind: CongestionWorking['kind'],
    step: () => void,
    applies: (before: TcpCongestionState, after: TcpCongestionState) => boolean,
  ) => {
    const before = control.state;
    step();
    const after = control.state;
    if (!applies(before, after)) return;
    working.push({
      stepIndex,
      kind,
      mss: after.mss,
      inflightBefore: before.inflight,
      ssthreshBefore: before.ssthresh,
      ssthresh: after.ssthresh,
      cwnd: after.cwnd,
    });
  };
  const lost: number[] = [];
  const loss = new DeterministicLossInjector(new Map([[CONN_ID, [3001, 9001, 10001]]]), {
    oneShot: true,
  });

  control.onSegmentSent(1001, MSS, 1);
  control.onAckReceived(2001, 100, 2);
  control.onSegmentSent(2001, MSS, 3);
  control.onAckReceived(3001, 100, 4);

  for (const seq of [3001, 4001, 5001, 6001]) {
    control.onSegmentSent(seq, MSS, seq === 3001 ? 5 : 6);
    if (loss.shouldDropSegment(CONN_ID, seq)) {
      lost.push(seq);
      continue;
    }
    const dupAckStep = seq === 4001 ? 7 : seq === 5001 ? 8 : 9;
    withWorking(
      dupAckStep,
      'fast-retransmit',
      () => control.onDupAck(3001, dupAckStep),
      (before, after) => before.phase !== 'fast-recovery' && after.phase === 'fast-recovery',
    );
    recordSsthresh(dupAckStep);
  }

  withWorking(
    10,
    'deflate',
    () => control.onAckReceived(7001, 120, 10),
    (before) => before.phase === 'fast-recovery',
  );
  // cwnd is 2000, so two segments go out: one segment never carries more than
  // the MSS. Both are lost, so no ACK — not even a duplicate — comes back.
  const tail = [9001, 10001];
  for (const seq of tail) {
    control.onSegmentSent(seq, MSS, 11);
  }
  const tailLost = tail.filter((seq) => loss.shouldDropSegment(CONN_ID, seq));
  lost.push(...tailLost);
  if (tailLost.length === tail.length) {
    withWorking(
      12,
      'rto',
      () => control.onRto(9001, 12),
      () => true,
    );
    recordSsthresh(12);
  }

  return { events: [...control.events], ssthreshByStep, working, lost };
}

type LossAnswer = 'fast-retransmit' | 'timeout';

/**
 * How the Client learned of each loss of the trace (REQ-715), read from the
 * trace's own events: a fast retransmit of 3001, a timeout that resends 9001.
 */
export function congestionAnswers(run: CongestionRun): { first: LossAnswer; tail: LossAnswer } {
  const how = (seq: number): LossAnswer =>
    run.events.some((event) => event.type === 'fast-retransmit' && event.seq === seq)
      ? 'fast-retransmit'
      : 'timeout';
  return { first: how(3001), tail: how(9001) };
}

const LOSS_OPTIONS: readonly { id: LossAnswer; label: { en: string; ja: string } }[] = [
  {
    id: 'fast-retransmit',
    label: {
      en: 'Three duplicate ACKs: it resends at once (fast retransmit)',
      ja: '重複 ACK が 3 つ届き、すぐ送り直す（高速再送）',
    },
  },
  {
    id: 'timeout',
    label: {
      en: 'Its timer runs out: it resends and cwnd drops to 1 MSS (timeout)',
      ja: 'タイマーが切れて送り直し、cwnd は 1 MSS に下がる（タイムアウト）',
    },
  },
];

const CONGESTION_WHY = {
  en: '3001: the three segments behind it, 4001, 5001 and 6001, each arrived and brought back a duplicate ACK 3001; the third made the Client resend 3001 at once (step 9), and a new ACK ended fast recovery (step 10). 9001 and 10001: nothing behind them arrived, so no ACK came back at all, not even a duplicate. Only the retransmission timer could tell the Client (step 12): it resent 9001, and cwnd fell to 1 MSS.',
  ja: '3001：後ろの 4001、5001、6001 はそれぞれ届き、重複 ACK 3001 を返しました。3 つ目で Client は 3001 をすぐ送り直し（ステップ 9）、新しい ACK で高速リカバリが終わりました（ステップ 10）。9001 と 10001：後ろに届いたセグメントがないので、ACK は重複 ACK さえ 1 つも返りません。Client に知らせられるのは再送タイマーだけで（ステップ 12）、9001 を送り直し、cwnd は 1 MSS に下がりました。',
};

const TRY_OPTIONS: readonly {
  id: CongestionTryRound['outcome'];
  label: { en: string; ja: string };
}[] = [
  LOSS_OPTIONS[0]!,
  LOSS_OPTIONS[1]!,
  { id: 'acked', label: { en: 'Nothing is lost', ja: '何も失われない' } },
];

function tryWhy(settings: CongestionTrySettings, rows: readonly CongestionTryRound[]) {
  const loss = settings.lossRound === null ? undefined : rows[settings.lossRound - 1];
  if (!loss || loss.outcome === 'acked') {
    return {
      en: 'No segment is lost, so every round is acknowledged and cwnd only grows.',
      ja: 'セグメントは失われないので、どの往復もすべて ACK され、cwnd は増えるだけです。',
    };
  }
  const behind = loss.segments - 1;
  return loss.outcome === 'fast-retransmit'
    ? {
        en: `Round ${loss.round} sends ${loss.segments} segments. The first is lost and the ${behind} behind it each bring back a duplicate ACK: ${loss.dupAcks} is three or more, so the sender resends at once.`,
        ja: `${loss.round} 回目の往復では ${loss.segments} 個のセグメントを送ります。最初の 1 個が失われ、後ろの ${behind} 個がそれぞれ重複 ACK を返します。${loss.dupAcks} 個は 3 つ以上なので、送信側はすぐ送り直します。`,
      }
    : {
        en: `Round ${loss.round} sends only ${loss.segments} segment${loss.segments === 1 ? '' : 's'}. The first is lost and only ${loss.dupAcks} duplicate ACK${loss.dupAcks === 1 ? '' : 's'} can come back, fewer than three, so the sender waits for its timer.`,
        ja: `${loss.round} 回目の往復で送るのは ${loss.segments} 個だけです。最初の 1 個が失われ、返る重複 ACK は ${loss.dupAcks} 個で 3 つに足りないので、送信側はタイマーを待ちます。`,
      };
}

const GLOSSARY: readonly (readonly [string, string, string])[] = [
  [
    'cwnd',
    'The congestion window: how many bytes the sender may have sent and not yet had acknowledged.',
    '輻輳ウィンドウ (congestion window)。送信側が、まだ ACK を受け取っていないまま送ってよいバイト数です。',
  ],
  [
    'ssthresh',
    'The slow-start threshold: while cwnd is below it, each ACK adds one MSS (slow start); once cwnd reaches it, growth slows to about one MSS per round trip (congestion avoidance).',
    'スロースタートしきい値 (slow-start threshold)。cwnd がこれより小さい間は ACK ごとに 1 MSS ずつ増え (スロースタート)、これに達すると往復ごとに約 1 MSS の緩やかな増え方になります (輻輳回避)。',
  ],
  [
    'MSS',
    'The maximum segment size: the most data one TCP segment carries — 1000 bytes in this lesson.',
    '最大セグメントサイズ (maximum segment size)。1 つの TCP セグメントが運ぶデータの上限で、このレッスンでは 1000 バイトです。',
  ],
  [
    'RTO',
    'The retransmission timeout: when no ACK arrives before this timer fires, the sender resends and drops cwnd to one MSS.',
    '再送タイムアウト (retransmission timeout)。このタイマーが切れるまで ACK が届かないと、送信側は再送し、cwnd を 1 MSS に下げます。',
  ],
];

const CLIENT = { id: 'client-1', ip: '10.0.1.10' };
const SERVER = { id: 'server-1', ip: '10.0.2.10' };
/**
 * A lost segment is dropped at the Router, on its way out to the Server. Its
 * interface towards the Server is taken down for that one send: a link taken
 * down instead makes the Router report "no route" back to the Client in ICMP,
 * which no congestion loss does.
 */
const LOSS_AT_ROUTER: FailureState = {
  ...EMPTY_FAILURE_STATE,
  downInterfaceIds: new Set(['router-1:eth1']),
};
/** How long each packet of the trace has on the diagram while "Run trace" plays. */
const WIRE_MS = 1100;

/** The trace's packet as a TCP segment the simulator can carry. */
function wireFrame(packet: CongestionWirePacket): InFlightPacket {
  const [src, dst] = packet.from === 'client' ? [CLIENT, SERVER] : [SERVER, CLIENT];
  const fromClient = packet.from === 'client';
  return {
    id: `tcp-congestion-${packet.stepIndex}-${packet.kind}-${packet.number}`,
    srcNodeId: src.id,
    dstNodeId: dst.id,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp: src.ip,
        dstIp: dst.ip,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: fromClient ? 12345 : 443,
          dstPort: fromClient ? 443 : 12345,
          seq: fromClient ? packet.number : 1,
          ack: fromClient ? 1 : packet.number,
          flags: { syn: false, ack: true, fin: false, rst: false, psh: fromClient, urg: false },
          payload: { layer: 'raw', data: fromClient ? 'x'.repeat(MSS) : '' },
        },
      },
    },
    currentDeviceId: src.id,
    ingressPortId: '',
    path: [],
    timestamp: 0,
  };
}

/** Sends the packet on screen through the simulator, so the diagram carries it. */
function WireSender({ packet }: { packet: CongestionWirePacket | null }) {
  const { engine } = useSimulation();
  useEffect(() => {
    if (!packet) return;
    void engine.send(wireFrame(packet), packet.lost ? LOSS_AT_ROUTER : EMPTY_FAILURE_STATE);
  }, [engine, packet]);
  return null;
}

function TopologyPanel({ packet }: { packet: CongestionWirePacket | null }) {
  const t = useT();
  return (
    <div
      // A label on a plain div is dropped by assistive tech — `aria-label` is
      // prohibited without a role that takes a name, so this one announced
      // nothing at all. `group` rather than `img`: the panel holds the canvas
      // with its focusable devices and zoom controls, and calling that a
      // picture claims it has nothing to interact with.
      role="group"
      aria-label={t('TCP congestion demo topology', 'TCP 輻輳制御デモのトポロジー')}
      style={{
        position: 'relative',
        height: 240,
        border: '1px solid var(--netlab-border-subtle)',
        borderRadius: 8,
        background: 'var(--netlab-bg-surface)',
        marginBottom: 14,
        overflow: 'hidden',
      }}
    >
      <NetlabProvider defaultTopology={tcpHandshake.topology}>
        <SimulationProvider useMainThread>
          <WireSender packet={packet} />
          <NetlabCanvas style={{ height: 240 }} />
        </SimulationProvider>
      </NetlabProvider>
    </div>
  );
}

const TRY_SELECT = {
  minHeight: 44,
  padding: '6px 10px',
  borderRadius: 6,
  border: '1px solid var(--netlab-border)',
  background: 'var(--netlab-bg-primary)',
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 13,
} as const;

function tryOutcomeText(row: CongestionTryRound, t: (en: string, ja: string) => string): string {
  if (row.outcome === 'acked') return t('all acknowledged', 'すべて ACK');
  if (row.outcome === 'fast-retransmit') {
    return t(
      `1st lost · ${row.dupAcks} dup ACKs → fast retransmit`,
      `1 個目が失われた · 重複 ACK ${row.dupAcks} 個 → 高速再送`,
    );
  }
  return t(
    `1st lost · ${row.dupAcks} dup ACK${row.dupAcks === 1 ? '' : 's'} → timeout`,
    `1 個目が失われた · 重複 ACK ${row.dupAcks} 個 → タイムアウト`,
  );
}

/**
 * The same sender as the trace above, run round by round with the learner's
 * initial ssthresh and one lost segment (REQ-449). The scripted trace is not
 * touched; this is a separate run of the same rules.
 */
function CongestionTryPanel({
  settings,
  onChange,
  shown,
  onShow,
}: {
  settings: CongestionTrySettings;
  onChange: (next: CongestionTrySettings) => void;
  /** The rounds are shown only once the learner has predicted (REQ-716). */
  shown: boolean;
  onShow: (shown: boolean) => void;
}) {
  const t = useT();
  const rows = useMemo(() => runCongestionTry(settings), [settings]);
  return (
    <section
      data-testid="tcp-try"
      aria-label={t('Try it: your own loss', '試す：自分で選んだ損失')}
      style={{
        marginTop: 16,
        padding: 12,
        border: '1px solid var(--netlab-border-subtle)',
        borderRadius: 8,
        background: 'var(--netlab-bg-surface)',
        fontSize: 13,
        lineHeight: 1.6,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {t('Try it: your own loss', '試す：自分で選んだ損失')}
      </div>
      <p style={{ margin: '0 0 8px', color: 'var(--netlab-text-secondary)' }}>
        {t(
          `The same sender, for ${TRY_ROUNDS} round trips: each round it sends as many 1000-byte segments as cwnd allows. Choose where ssthresh starts and in which round the round's first segment is lost, then predict before the rounds are shown.`,
          `上と同じ送信側を ${TRY_ROUNDS} 往復動かします。各往復で、cwnd が許すだけ 1000 バイトのセグメントを送ります。ssthresh の初期値と、どの往復で最初のセグメントが失われるかを選び、往復を表示する前に予想してください。`,
        )}
      </p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {t('Initial ssthresh', 'ssthresh の初期値')}
          <select
            data-testid="tcp-try-ssthresh"
            value={settings.ssthresh}
            onChange={(event) => {
              onShow(false);
              onChange({ ...settings, ssthresh: Number(event.target.value) });
            }}
            style={TRY_SELECT}
          >
            {TRY_SSTHRESH_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value} B
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {t('Lose a segment in round', 'セグメントを失う往復')}
          <select
            data-testid="tcp-try-loss-round"
            value={settings.lossRound ?? 'none'}
            onChange={(event) => {
              onShow(false);
              onChange({
                ...settings,
                lossRound: event.target.value === 'none' ? null : Number(event.target.value),
              });
            }}
            style={TRY_SELECT}
          >
            <option value="none">{t('none', 'なし')}</option>
            {Array.from({ length: TRY_ROUNDS }, (_, i) => i + 1).map((round) => (
              <option key={round} value={round}>
                {round}
              </option>
            ))}
          </select>
        </label>
      </div>
      <PredictGate
        key={`${settings.ssthresh} ${settings.lossRound ?? 'none'}`}
        prefix="tcp-try"
        question={{
          en:
            settings.lossRound === null
              ? 'With no loss chosen, what happens over the rounds?'
              : `How does the sender learn of the loss in round ${settings.lossRound}?`,
          ja:
            settings.lossRound === null
              ? '損失を選ばないと、往復のあいだに何が起きるでしょう？'
              : `${settings.lossRound} 回目の往復の損失に、送信側はどう気づくでしょう？`,
        }}
        options={TRY_OPTIONS}
        answer={tryAnswer(settings)}
        phase={shown ? 'done' : 'ready'}
        runLabel={{ en: 'Run these rounds', ja: 'この設定で往復を回す' }}
        why={tryWhy(settings, rows)}
        onRun={() => onShow(true)}
        onAgain={() => onShow(false)}
      />
      {shown ? (
        <table
          data-testid="tcp-try-rounds"
          style={{
            borderCollapse: 'collapse',
            width: '100%',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          <thead>
            <tr style={{ textAlign: 'left' }}>
              <th style={{ padding: '2px 6px' }}>{t('round', '往復')}</th>
              <th style={{ padding: '2px 6px' }}>cwnd</th>
              <th style={{ padding: '2px 6px' }}>ssthresh</th>
              <th style={{ padding: '2px 6px' }}>{t('segments', 'セグメント')}</th>
              <th style={{ padding: '2px 6px' }}>{t('what happened', '起きたこと')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.round}
                data-testid={`tcp-try-round-${row.round}`}
                data-outcome={row.outcome}
                style={{ borderTop: '1px solid var(--netlab-border-subtle)' }}
              >
                <td style={{ padding: '2px 6px' }}>{row.round}</td>
                <td style={{ padding: '2px 6px' }}>{row.cwndBefore} B</td>
                <td style={{ padding: '2px 6px' }}>{row.ssthreshBefore} B</td>
                <td style={{ padding: '2px 6px' }}>{row.segments}</td>
                <td style={{ padding: '2px 6px' }}>
                  {tryOutcomeText(row, t)}
                  {row.outcome !== 'acked'
                    ? t(
                        ` · ssthresh ${row.ssthreshAfter} B, cwnd ${row.cwndAfter} B`,
                        ` · ssthresh ${row.ssthreshAfter} B、cwnd ${row.cwndAfter} B`,
                      )
                    : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

export default function TcpCongestionDemo() {
  return (
    <DemoShell
      title="TCP Congestion Control"
      desc="Slow start, fast retransmit, recovery, and RTO on one deterministic trace."
    >
      <TcpCongestionDemoInner />
    </DemoShell>
  );
}

export function TcpCongestionDemoInner() {
  const t = useT();
  // Empty until the learner runs it. The trace is deterministic, so drawing it
  // at mount made the lesson's one button recompute an identical array — press
  // it and nothing on the screen changed.
  const [run, setRun] = useState<CongestionRun | null>(null);
  // While "Run trace" plays (REQ-522): the packet of the trace on the wire.
  // Null once every step is shown.
  const [playhead, setPlayhead] = useState<number | null>(null);
  const wire = useMemo(() => (run ? congestionWire(run) : []), [run]);
  const onWire = playhead === null ? null : (wire[playhead] ?? null);
  useEffect(() => {
    if (playhead === null) return undefined;
    const timer = setTimeout(
      () => setPlayhead(playhead + 1 < wire.length ? playhead + 1 : null),
      WIRE_MS,
    );
    return () => clearTimeout(timer);
  }, [playhead, wire.length]);
  const [trySettings, setTrySettings] = useState<CongestionTrySettings>(TRY_DEFAULTS);
  const [tryShown, setTryShown] = useState(false);
  const answers = run ? congestionAnswers(run) : undefined;
  // The verdict waits until the trace has played, or every step is shown (REQ-715).
  const revealed = run !== null && playhead === null;
  const notesByStep = useMemo(
    () =>
      run?.working.map((working) => ({
        stepIndex: working.stepIndex,
        text: congestionWorkingText(working, t),
      })),
    [run, t],
  );

  return (
    <main
      style={{
        height: '100%',
        overflow: 'auto',
        padding: 18,
        background: 'var(--netlab-bg-primary)',
        color: 'var(--netlab-text-primary)',
      }}
    >
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <TopologyPanel packet={onWire} />
        {onWire ? (
          <div
            data-testid="tcp-congestion-wire"
            aria-live="polite"
            style={{ margin: '-6px 0 12px', fontFamily: 'monospace', fontSize: 13 }}
          >
            {congestionWireText(onWire, t)}
          </div>
        ) : null}
        <CongestionRules />

        <PredictAndSend
          prefix="tcp-congestion"
          questions={[
            {
              id: 'first',
              question: {
                en: 'Step 5: segment 3001 is lost, and 4001, 5001 and 6001 behind it arrive. How does the Client learn that 3001 is lost?',
                ja: 'ステップ 5：セグメント 3001 が失われ、後ろの 4001、5001、6001 は届きます。Client は 3001 が失われたことにどう気づくでしょう？',
              },
              options: LOSS_OPTIONS,
              answer: answers?.first,
            },
            {
              id: 'tail',
              question: {
                en: 'Step 11: the Client sends 9001 and 10001, and both are lost. How does it learn of it?',
                ja: 'ステップ 11：Client は 9001 と 10001 を送り、どちらも失われます。Client はどう気づくでしょう？',
              },
              options: LOSS_OPTIONS,
              answer: answers?.tail,
            },
          ]}
          sendLabel={{ en: 'Run trace', ja: 'トレースを実行' }}
          sendingLabel={{ en: 'Playing the trace…', ja: 'トレースを再生中…' }}
          onSend={() => {
            setRun(runCongestionTrace());
            setPlayhead(0);
          }}
          onAgain={() => {
            setRun(null);
            setPlayhead(null);
          }}
          revealed={revealed}
          sending={run !== null && playhead !== null}
          why={CONGESTION_WHY}
        />
        {onWire ? (
          <div style={{ display: 'flex', gap: 10, margin: '8px 0 12px' }}>
            <button
              type="button"
              data-testid="tcp-congestion-skip"
              onClick={() => setPlayhead(null)}
              style={{
                border: '1px solid var(--netlab-border-subtle)',
                borderRadius: 6,
                background: 'transparent',
                color: 'var(--netlab-text-primary)',
                padding: '8px 12px',
                fontFamily: 'monospace',
                cursor: 'pointer',
              }}
            >
              {t('Show every step', 'すべてのステップを表示')}
            </button>
          </div>
        ) : null}

        <TcpCongestionPanel
          events={run?.events ?? NO_EVENTS}
          {...(run ? { ssthreshByStep: run.ssthreshByStep } : {})}
          {...(notesByStep ? { notesByStep } : {})}
          {...(onWire ? { throughStep: onWire.stepIndex } : {})}
        />

        <dl
          aria-label={t('Terms used on the chart', 'グラフで使う用語')}
          style={{
            margin: '12px 0 0',
            display: 'grid',
            gridTemplateColumns: 'max-content 1fr',
            gap: '4px 10px',
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--netlab-text-secondary)',
          }}
        >
          {GLOSSARY.map(([term, en, ja]) => (
            <Fragment key={term}>
              <dt style={{ fontFamily: 'monospace', color: 'var(--netlab-text-primary)' }}>
                {term}
              </dt>
              <dd style={{ margin: 0 }}>{t(en, ja)}</dd>
            </Fragment>
          ))}
        </dl>

        <section
          aria-label={t('TCP congestion walkthrough', 'TCP 輻輳制御の流れ')}
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
            fontSize: 13,
            lineHeight: 1.6,
            color: 'var(--netlab-text-secondary)',
          }}
        >
          <p style={{ margin: 0 }}>
            {t(
              'The first ACKs grow cwnd from two MSS (2000 bytes) through slow start until it reaches ssthresh, 4000 bytes. These two starting values are chosen small here so that the whole trace fits on the chart: real stacks start with ssthresh effectively unbounded (RFC 5681 says to set it arbitrarily high) and, since RFC 6928, an initial window of up to 10 segments.',
              '最初の ACK が届くたびに、cwnd は 2 MSS (2000 バイト) からスロースタートで増えていき、ssthresh の 4000 バイトに達するまで続きます。この 2 つの初期値は、トレース全体がグラフに収まるように、ここではあえて小さくしてあります。実際の TCP 実装では、ssthresh の初期値は事実上無制限で (RFC 5681 は任意に大きな値にするよう定めています)、初期ウィンドウは RFC 6928 以降、最大 10 セグメントです。',
            )}
          </p>
        </section>

        {run ? (
          <>
            <CongestionTryPanel
              settings={trySettings}
              onChange={setTrySettings}
              shown={tryShown}
              onShow={setTryShown}
            />
            <LessonChallenges
              lessonId="tcp-congestion"
              pending={!tryShown}
              challenges={tcpCongestionChallenges(trySettings)}
            />
          </>
        ) : null}
      </div>
    </main>
  );
}
