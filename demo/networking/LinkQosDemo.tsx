import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { LinkDetailPanel } from '../../src/components/LinkDetailPanel';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { LinkQosConfig, LinkShaperClass, LinkShaperConfig } from '../../src/types/link';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonPinned, LessonSplit } from '../components/LessonPanel';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { stepsToPropagate, stepsToTransmit } from '../../src/simulation/LinkQueue';
import {
  ASKED_QUEUE,
  BURST_PACKETS,
  BURST_QUEUES,
  burstWhy,
  linkQosChallenges,
  runBurst,
  type BurstLink,
  type BurstRun,
} from './linkQosBurst';

/** The IP packet the burst sends, and the bandwidth the link starts with. */
export const BURST_PACKET_BYTES = 1500;
const DEFAULT_BANDWIDTH_BPS = 1_000_000;
/** IP (20) and UDP (8) headers around the burst's payload. */
const BURST_HEADER_BYTES = 28;

function route(nodeId: string, destination: string, nextHop: string, metric = 0) {
  return {
    nodeId,
    destination,
    nextHop,
    metric,
    protocol: 'static' as const,
    adminDistance: 1,
  };
}

function buildTopology(): NetworkTopology {
  return {
    nodes: [
      {
        id: 'client-1',
        type: 'client',
        position: { x: 60, y: 220 },
        data: {
          label: 'Client',
          role: 'client',
          layerId: 'l7',
          ip: '10.0.0.10',
          mac: '02:00:00:00:00:10',
        },
      },
      {
        id: 'r1',
        type: 'router',
        position: { x: 220, y: 220 },
        data: {
          label: 'R1',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.0.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:01:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.1.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:01:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.0.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.1.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: '10.0.1.2', metric: 10 },
          ],
        },
      },
      {
        id: 'r2',
        type: 'router',
        position: { x: 380, y: 220 },
        data: {
          label: 'R2',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.1.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:02:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.2.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:02:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.1.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.2.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.0.0/24', nextHop: '10.0.1.1', metric: 10 },
            { destination: '10.0.4.0/24', nextHop: '10.0.2.2', metric: 10 },
          ],
        },
      },
      {
        id: 'r3',
        type: 'router',
        position: { x: 540, y: 220 },
        data: {
          label: 'R3',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.2.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:03:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.4.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:03:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.2.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.0.0/24', nextHop: '10.0.2.1', metric: 10 },
          ],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 700, y: 220 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.4.10',
          mac: '02:00:00:00:00:20',
        },
      },
    ],
    edges: [
      { id: 'e-client-r1', source: 'client-1', target: 'r1' },
      { id: 'e-r1-r2', source: 'r1', target: 'r2' },
      {
        id: 'e-r2-r3',
        source: 'r2',
        target: 'r3',
        data: {
          link: {
            bandwidthBps: DEFAULT_BANDWIDTH_BPS,
            propagationDelayMs: 20,
            lossPct: 5,
            queueDepthSegments: 100,
            lossSeed: 42,
          },
        },
      },
      { id: 'e-r3-server', source: 'r3', target: 'server-1' },
    ],
    areas: [],
    routeTables: new Map([
      [
        'r1',
        [
          route('r1', '10.0.0.0/24', 'direct'),
          route('r1', '10.0.1.0/30', 'direct'),
          route('r1', '10.0.4.0/24', '10.0.1.2', 10),
        ],
      ],
      [
        'r2',
        [
          route('r2', '10.0.1.0/30', 'direct'),
          route('r2', '10.0.2.0/30', 'direct'),
          route('r2', '10.0.0.0/24', '10.0.1.1', 10),
          route('r2', '10.0.4.0/24', '10.0.2.2', 10),
        ],
      ],
      [
        'r3',
        [
          route('r3', '10.0.2.0/30', 'direct'),
          route('r3', '10.0.4.0/24', 'direct'),
          route('r3', '10.0.0.0/24', '10.0.2.1', 10),
        ],
      ],
    ]),
  };
}

function updateQos(topology: NetworkTopology, link: LinkQosConfig): NetworkTopology {
  return {
    ...topology,
    edges: topology.edges.map((edge) =>
      edge.id === 'e-r2-r3'
        ? {
            ...edge,
            data: {
              ...(edge.data ?? {}),
              link,
            },
          }
        : edge,
    ),
  };
}

const FIELD_LABEL: CSSProperties = {
  display: 'grid',
  gap: 4,
  fontSize: 12,
  color: 'var(--netlab-text-secondary)',
};

const INPUT: CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  border: '1px solid var(--netlab-border-subtle)',
  borderRadius: 6,
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  padding: '5px 6px',
  minWidth: 0,
};

const SECONDARY_BUTTON: CSSProperties = {
  ...LESSON_BUTTON,
  background: 'var(--netlab-bg-primary)',
  color: 'var(--netlab-text-primary)',
  border: '1px solid var(--netlab-border)',
};

const CARD: CSSProperties = {
  marginTop: 14,
  padding: 12,
  borderRadius: 8,
  border: '1px solid var(--netlab-border-subtle)',
  display: 'grid',
  gap: 10,
};

const DEFAULT_CLASSES: readonly LinkShaperClass[] = [
  { id: 'ef', dscp: [46], weightPct: 80, queueDepthSegments: 8 },
  { id: 'be', dscp: [], weightPct: 20, queueDepthSegments: 8, default: true },
];

interface ClassDraft {
  name: string;
  weight: string;
  queue: string;
  dscp: string;
  isDefault: boolean;
}

function toDraft(klass: LinkShaperClass): ClassDraft {
  return {
    name: klass.id,
    weight: String(klass.weightPct),
    queue: String(klass.queueDepthSegments),
    dscp: klass.dscp.join(', '),
    isDefault: klass.default === true,
  };
}

/**
 * Build the shaper from the labelled fields, or say in words what is wrong.
 * The same rules the advanced text editor applies: one default class, weights
 * adding up to 100, DSCP values 0–63 each in one class only.
 */
export function shaperFromDrafts(
  drafts: readonly ClassDraft[],
  t: (en: string, ja: string) => string,
): { shaper: LinkShaperConfig } | { error: string } {
  const classes: LinkShaperClass[] = [];
  const seenDscp = new Set<number>();
  for (const draft of drafts) {
    const name = draft.name.trim();
    const weight = Number(draft.weight);
    const queue = Number(draft.queue);
    const dscpParts = draft.dscp
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const dscp = dscpParts.map(Number);
    if (name === '') return { error: t('Every class needs a name.', 'クラスには名前が必要です。') };
    if (!Number.isFinite(weight) || weight < 1 || weight > 100) {
      return {
        error: t(`Weight of ${name} must be 1–100.`, `${name} の重みは 1〜100 にしてください。`),
      };
    }
    if (!Number.isInteger(queue) || queue < 1) {
      return {
        error: t(
          `Queue length of ${name} must be 1 or more.`,
          `${name} のキューの長さは 1 以上にしてください。`,
        ),
      };
    }
    for (const value of dscp) {
      if (!Number.isInteger(value) || value < 0 || value > 63) {
        return {
          error: t(
            `DSCP values of ${name} must be whole numbers 0–63.`,
            `${name} の DSCP は 0〜63 の整数にしてください。`,
          ),
        };
      }
      if (seenDscp.has(value)) {
        return {
          error: t(
            `DSCP ${value} is in more than one class.`,
            `DSCP ${value} が複数のクラスに入っています。`,
          ),
        };
      }
      seenDscp.add(value);
    }
    classes.push({
      id: name,
      weightPct: weight,
      queueDepthSegments: queue,
      dscp,
      ...(draft.isDefault ? { default: true } : {}),
    });
  }
  if (new Set(classes.map((klass) => klass.id)).size !== classes.length) {
    return { error: t('Two classes share a name.', '同じ名前のクラスがあります。') };
  }
  if (classes.filter((klass) => klass.default).length !== 1) {
    return {
      error: t('Choose exactly one default class.', '既定のクラスをちょうど1つ選んでください。'),
    };
  }
  const total = classes.reduce((sum, klass) => sum + klass.weightPct, 0);
  if (total < 99 || total > 101) {
    return {
      error: t(
        `Weights add up to ${total}; make them 100.`,
        `重みの合計が ${total} です。100 にしてください。`,
      ),
    };
  }
  return { shaper: { classes } };
}

/** One line about what happened to the packet on the shaped link. */
export function burstOutcome(
  trace: PacketTrace | null,
  t: (en: string, ja: string) => string,
): string {
  if (!trace) return t('No packet was sent.', 'パケットは送られませんでした。');
  const drop = trace.hops.find((hop) => hop.action === 'link:dropped');
  if (drop) {
    const reason = drop.linkQos?.reason;
    return reason === 'loss'
      ? t('Dropped on the link by random loss.', 'リンクのランダムな損失で落ちました。')
      : reason === 'queue-full'
        ? t('Dropped: the link queue was full.', 'リンクのキューがいっぱいで落ちました。')
        : t('Dropped on the link.', 'リンクで落ちました。');
  }
  const arrived = trace.hops.find((hop) => hop.action === 'link:arrived');
  const latency = arrived?.linkQos?.totalLatencySteps;
  if (trace.status === 'delivered') {
    return latency !== undefined
      ? t(
          `Delivered — ${latency} ms to cross the link.`,
          `届きました — リンクの通過に ${latency} ms かかりました。`,
        )
      : t('Delivered.', '届きました。');
  }
  return t('Dropped before reaching the server.', 'サーバに届く前に落ちました。');
}

/**
 * The two parts of the time on the link, read from the same trace the total
 * comes from: sending is the time the transmitter was busy with the packet,
 * propagation is the rest.
 */
export function burstBreakdown(
  trace: PacketTrace | null,
  t: (en: string, ja: string) => string,
): string | null {
  if (!trace || trace.status !== 'delivered') return null;
  const sent = trace.hops.find(
    (hop) => hop.linkQos?.txStartAtStep !== undefined && hop.linkQos.txEndAtStep !== undefined,
  )?.linkQos;
  const total = trace.hops.find((hop) => hop.action === 'link:arrived')?.linkQos?.totalLatencySteps;
  if (sent?.txStartAtStep === undefined || sent.txEndAtStep === undefined || total === undefined) {
    return null;
  }
  const sending = sent.txEndAtStep - sent.txStartAtStep;
  const propagation = total - sending;
  return t(
    `sending ${sending} ms + propagation ${propagation} ms = ${total} ms`,
    `送り出し ${sending} ms ＋ 伝搬 ${propagation} ms ＝ ${total} ms`,
  );
}

/**
 * The settings on the link when the packet was sent, to read beside its
 * result: fields edited since but not applied are not among them.
 */
export function burstSettings(link: LinkQosConfig, t: (en: string, ja: string) => string): string {
  const bps = link.bandwidthBps?.toLocaleString('en-US') ?? '—';
  const delay = link.propagationDelayMs ?? 0;
  const loss = link.lossPct ?? 0;
  return t(
    `Measured at ${bps} bps, ${delay} ms delay, ${loss}% loss.`,
    `測定時の設定: 帯域 ${bps} bps、伝搬遅延 ${delay} ms、損失率 ${loss}%`,
  );
}

/** The two parts of one packet's time on the link, as the simulator counts them. */
export function packetTime(link: LinkQosConfig): {
  readonly sending: number;
  readonly propagation: number;
  readonly total: number;
} {
  const sending = stepsToTransmit(BURST_PACKET_BYTES, link.bandwidthBps);
  const propagation = stepsToPropagate(link.propagationDelayMs);
  return { sending, propagation, total: sending + propagation };
}

/** The times offered before the first packet: each part alone, both, and one times the other. */
export function packetTimeOptions(link: LinkQosConfig): number[] {
  const { sending, propagation, total } = packetTime(link);
  return [...new Set([sending, propagation, total, sending * propagation])].sort((a, b) => a - b);
}

/** What the learner needs to work the time out, and not the time itself (REQ-660). */
export function linkQosBrief(t: (en: string, ja: string) => string): string[] {
  return [
    t(
      'The time a packet takes to cross one link is the time to send its bits onto the wire (serialisation) plus the link’s propagation delay, the time the last bit then travels to the other end.',
      'パケットが 1 本のリンクを渡る時間は、そのビットを回線に送り出す時間（シリアル化）に、リンクの伝搬遅延を足したものです。伝搬遅延は、送り出した最後のビットが反対側に着くまでの時間です。',
    ),
    t(
      'Sending time = packet size × 8 ÷ bandwidth. The lesson rounds it up to a whole millisecond.',
      '送り出し時間 ＝ パケットサイズ × 8 ÷ 帯域。このレッスンでは 1 ms 単位に切り上げます。',
    ),
  ];
}

/** The same formula with the numbers of the packet just measured, shown after it. */
export function linkQosWorked(
  link: LinkQosConfig,
  t: (en: string, ja: string) => string,
): string[] {
  const bandwidth = link.bandwidthBps ?? DEFAULT_BANDWIDTH_BPS;
  const bits = (BURST_PACKET_BYTES * 8).toLocaleString('en-US');
  const bps = bandwidth.toLocaleString('en-US');
  const { sending } = packetTime(link);
  return [
    t(
      `${BURST_PACKET_BYTES} × 8 = ${bits} bits, and ${bits} bits ÷ ${bps} bps = ${sending} ms.`,
      `${BURST_PACKET_BYTES} × 8 ＝ ${bits} ビット、${bits} ビット ÷ ${bps} bps ＝ ${sending} ms。`,
    ),
    t(
      'Changes to bandwidth, propagation delay and loss take effect only after you press “Apply to the link”; then send the packet again.',
      '帯域、伝搬遅延、損失率の変更は、「リンクに適用」を押して初めて反映されます。押したあとで、もう一度パケットを送ってください。',
    ),
    t(
      `The ${BURST_PACKET_BYTES} bytes are the IP packet only. Real Ethernet also sends its header and checksum, a preamble and an inter-frame gap (38 more bytes), so a real link takes slightly longer.`,
      `この ${BURST_PACKET_BYTES} バイトは IP パケットだけの大きさです。実際のイーサネットでは、ヘッダとチェックサム、プリアンブル、フレーム間ギャップ（合わせて 38 バイト）も送るので、実際のリンクではもう少し長くかかります。`,
    ),
  ];
}

const UNAPPLIED: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--netlab-accent-yellow)',
};

const APPLY_ROW: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
};

export function QosFields({
  link,
  onQosChange,
}: {
  readonly link: LinkQosConfig;
  readonly onQosChange: (link: LinkQosConfig) => void;
}) {
  const t = useT();
  const [bandwidth, setBandwidth] = useState(String(link.bandwidthBps ?? ''));
  const [delay, setDelay] = useState(String(link.propagationDelayMs ?? ''));
  const [loss, setLoss] = useState(link.lossPct ?? 0);
  // What the class fields showed when they were last read from the link.
  const [appliedDrafts] = useState<ClassDraft[]>(() =>
    (link.shaper?.classes ?? DEFAULT_CLASSES).map(toDraft),
  );
  const [drafts, setDrafts] = useState(appliedDrafts);
  const [shaperNote, setShaperNote] = useState<string | null>(null);

  const bandwidthValue = Number(bandwidth);
  const delayValue = Number(delay);
  const linkError =
    !Number.isFinite(bandwidthValue) || bandwidthValue <= 0
      ? t('Bandwidth must be more than 0 bps.', '帯域は 0 bps より大きくしてください。')
      : !Number.isFinite(delayValue) || delayValue < 0 || delayValue > 1000
        ? t('Delay must be 0–1000 ms.', '伝搬遅延は 0〜1000 ms にしてください。')
        : null;
  const shaperResult = shaperFromDrafts(drafts, t);
  // A field takes effect only once applied; until then the link, and any
  // packet sent across it, still has the earlier value.
  const linkUnapplied =
    bandwidth !== String(link.bandwidthBps ?? '') ||
    delay !== String(link.propagationDelayMs ?? '') ||
    loss !== (link.lossPct ?? 0);
  const classesUnapplied = JSON.stringify(drafts) !== JSON.stringify(appliedDrafts);

  const updateDraft = (index: number, patch: Partial<ClassDraft>) =>
    setDrafts((current) =>
      current.map((draft, i) =>
        i === index
          ? { ...draft, ...patch }
          : patch.isDefault
            ? { ...draft, isDefault: false }
            : draft,
      ),
    );

  const applyLink = () => {
    if (linkError) return;
    onQosChange({
      ...link,
      bandwidthBps: bandwidthValue,
      propagationDelayMs: delayValue,
      lossPct: loss,
      lossSeed: link.lossSeed ?? 42,
    });
  };

  const applyShaper = () => {
    if ('error' in shaperResult) return;
    onQosChange({ ...link, shaper: shaperResult.shaper });
    setShaperNote(t('Classes applied to R2 → R3.', 'クラスを R2 → R3 のリンクに適用しました。'));
  };

  return (
    <>
      <section data-testid="link-qos-fields" style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700 }}>
          {t('The R2 → R3 link', 'R2 → R3 のリンク')}
        </div>
        <label style={FIELD_LABEL}>
          {t('Bandwidth (bps)', '帯域 (bps)')}
          <input
            data-testid="link-qos-bandwidth"
            type="number"
            min={1}
            value={bandwidth}
            onChange={(event) => setBandwidth(event.currentTarget.value)}
            style={INPUT}
          />
        </label>
        <label style={FIELD_LABEL}>
          {t('Propagation delay (ms)', '伝搬遅延 (ms)')}
          <input
            data-testid="link-qos-delay"
            type="number"
            min={0}
            max={1000}
            value={delay}
            onChange={(event) => setDelay(event.currentTarget.value)}
            style={INPUT}
          />
        </label>
        <label style={FIELD_LABEL}>
          <span>
            {t('Loss', '損失率')}:{' '}
            <output
              data-testid="link-qos-loss-value"
              style={{ color: 'var(--netlab-text-primary)' }}
            >
              {loss}%
            </output>
          </span>
          <input
            data-testid="link-qos-loss"
            type="range"
            min={0}
            max={50}
            value={loss}
            aria-valuetext={`${loss}%`}
            onChange={(event) => setLoss(Number(event.currentTarget.value))}
          />
        </label>
        {linkError && (
          <div role="alert" style={{ color: 'var(--netlab-accent-red)', fontSize: 12 }}>
            {linkError}
          </div>
        )}
        <div style={APPLY_ROW}>
          <button
            type="button"
            data-testid="link-qos-apply"
            disabled={linkError !== null}
            onClick={applyLink}
            style={LESSON_BUTTON}
          >
            {t('Apply to the link', 'リンクに適用')}
          </button>
          {linkUnapplied && (
            <span role="status" data-testid="link-qos-unapplied" style={UNAPPLIED}>
              {t(
                'Not applied yet: the link still has the earlier settings.',
                '未適用: リンクはまだ前の設定のままです。',
              )}
            </span>
          )}
        </div>
      </section>

      <section data-testid="link-qos-classes" style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700 }}>
          {t('Traffic classes', 'トラフィックのクラス')}
        </div>
        <div data-testid="link-qos-weight-note" style={{ fontSize: 12, lineHeight: 1.6 }}>
          {t(
            'A class’s weight is its share of the link when several classes have packets waiting at the same time. A packet with no competition is not slowed by a low weight, so changing the weights does not change the time of the one packet this lesson sends.',
            'クラスの重みは、複数のクラスのパケットが同時に待っているときに、リンクを分け合う割合です。競合する相手がいないパケットは、重みが小さくても遅くなりません。そのため、重みを変えても、このレッスンで送る 1 個のパケットの時間は変わりません。',
          )}
        </div>
        {drafts.map((draft, index) => (
          <fieldset
            key={index}
            data-testid={`link-qos-class-${index}`}
            style={{
              margin: 0,
              padding: 8,
              border: '1px solid var(--netlab-border-subtle)',
              borderRadius: 6,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
            }}
          >
            <legend style={{ fontSize: 11, color: 'var(--netlab-text-secondary)' }}>
              {t(`Class ${index + 1}`, `クラス ${index + 1}`)}
            </legend>
            <label style={FIELD_LABEL}>
              {t('Name', '名前')}
              <input
                data-testid={`link-qos-class-${index}-name`}
                value={draft.name}
                onChange={(event) => updateDraft(index, { name: event.currentTarget.value })}
                style={INPUT}
              />
            </label>
            <label style={FIELD_LABEL}>
              {t('Weight (%)', '重み (%)')}
              <input
                data-testid={`link-qos-class-${index}-weight`}
                type="number"
                min={1}
                max={100}
                value={draft.weight}
                onChange={(event) => updateDraft(index, { weight: event.currentTarget.value })}
                style={INPUT}
              />
            </label>
            <label style={FIELD_LABEL}>
              {t('Queue length (packets)', 'キューの長さ (パケット数)')}
              <input
                data-testid={`link-qos-class-${index}-queue`}
                type="number"
                min={1}
                value={draft.queue}
                onChange={(event) => updateDraft(index, { queue: event.currentTarget.value })}
                style={INPUT}
              />
            </label>
            <label style={FIELD_LABEL}>
              {t('DSCP values (comma-separated)', 'DSCP の値 (カンマ区切り)')}
              <input
                data-testid={`link-qos-class-${index}-dscp`}
                value={draft.dscp}
                onChange={(event) => updateDraft(index, { dscp: event.currentTarget.value })}
                style={INPUT}
              />
            </label>
            <label style={{ ...FIELD_LABEL, gridColumn: '1 / -1', display: 'flex', gap: 6 }}>
              <input
                type="radio"
                name="link-qos-default-class"
                checked={draft.isDefault}
                onChange={() => updateDraft(index, { isDefault: true })}
              />
              {t(
                'Default class (takes packets no DSCP value matches)',
                '既定のクラス (どの DSCP にも当てはまらないパケットが入る)',
              )}
            </label>
            {drafts.length > 1 && (
              <button
                type="button"
                onClick={() => setDrafts((current) => current.filter((_, i) => i !== index))}
                style={{ ...SECONDARY_BUTTON, gridColumn: '1 / -1', justifySelf: 'start' }}
              >
                {t('Remove class', 'クラスを削除')}
              </button>
            )}
          </fieldset>
        ))}
        <button
          type="button"
          onClick={() =>
            setDrafts((current) => [
              ...current,
              {
                name: `c${current.length + 1}`,
                weight: '10',
                queue: '8',
                dscp: '',
                isDefault: false,
              },
            ])
          }
          style={{ ...SECONDARY_BUTTON, justifySelf: 'start' }}
        >
          {t('Add class', 'クラスを追加')}
        </button>
        {'error' in shaperResult && (
          <div role="alert" style={{ color: 'var(--netlab-accent-red)', fontSize: 12 }}>
            {shaperResult.error}
          </div>
        )}
        <div style={APPLY_ROW}>
          <button
            type="button"
            data-testid="link-qos-apply-classes"
            disabled={'error' in shaperResult}
            onClick={applyShaper}
            style={LESSON_BUTTON}
          >
            {t('Apply classes', 'クラスを適用')}
          </button>
          {classesUnapplied && (
            <span role="status" data-testid="link-qos-classes-unapplied" style={UNAPPLIED}>
              {t(
                'Not applied yet: the link still has the earlier classes.',
                '未適用: リンクはまだ前のクラスのままです。',
              )}
            </span>
          )}
        </div>
        {shaperNote && (
          <div role="status" style={{ fontSize: 12 }}>
            {shaperNote}
          </div>
        )}
      </section>
    </>
  );
}

/** One packet as it was measured: the engine's trace, and the link as that send saw it. */
interface Measured {
  readonly trace: PacketTrace | null;
  readonly link: LinkQosConfig;
}

const RADIOS: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };

/** One question answered with a choice of short values. */
function Choices<Value extends number>({
  testId,
  label,
  options,
  chosen,
  answer,
  revealed,
  disabled,
  onChoose,
  show,
}: {
  testId: string;
  label: string;
  options: readonly Value[];
  chosen: Value | null;
  answer?: Value;
  revealed: boolean;
  disabled: boolean;
  onChoose: (value: Value) => void;
  show: (value: Value) => ReactNode;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={RADIOS}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={chosen === option}
          data-testid={`${testId}-${option}`}
          disabled={disabled}
          onClick={() => onChoose(option)}
          style={{ ...lessonChoice(chosen === option), minWidth: 64 }}
        >
          {predictionMark(option, chosen, answer, revealed)}
          {show(option)}
        </button>
      ))}
    </div>
  );
}

const BAR = { wait: 'var(--netlab-border-strong)', send: '#0f766e', travel: '#0369a1' } as const;

/** The burst drawn over time: who waits, who is being sent, who is travelling, who is dropped. */
function BurstTimeline({ run }: { readonly run: BurstRun }) {
  const t = useT();
  const percent = (ms: number) => `${(100 * ms) / Math.max(1, run.lastArrivalMs)}%`;
  return (
    <div data-testid="link-qos-queue-timeline" style={{ display: 'grid', gap: 4, marginTop: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 11 }}>
        {(
          [
            ['wait', t('waiting in the queue', 'キューで待つ')],
            ['send', t('being sent', '送り出し中')],
            ['travel', t('propagation', '伝搬')],
          ] as const
        ).map(([part, label]) => (
          <span key={part}>
            <span
              aria-hidden="true"
              style={{ display: 'inline-block', width: 10, height: 10, background: BAR[part] }}
            />{' '}
            {label}
          </span>
        ))}
      </div>
      {run.packets.map((packet) => (
        <div
          key={packet.number}
          data-testid={`link-qos-queue-packet-${packet.number}`}
          data-dropped={String(packet.dropped)}
          style={{
            display: 'grid',
            gridTemplateColumns: '18px minmax(0, 1fr) 62px',
            alignItems: 'center',
            gap: 6,
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          <span>{packet.number}</span>
          <span style={{ display: 'flex', height: 12 }}>
            {packet.sendFrom !== null && packet.sendTo !== null && packet.arrives !== null ? (
              <>
                <span style={{ width: percent(packet.sendFrom), background: BAR.wait }} />
                <span
                  style={{
                    width: percent(packet.sendTo - packet.sendFrom),
                    background: BAR.send,
                  }}
                />
                <span
                  style={{
                    width: percent(packet.arrives - packet.sendTo),
                    background: BAR.travel,
                  }}
                />
              </>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--netlab-accent-red)' }}>
                {t('queue full: dropped', 'キューがいっぱいで破棄')}
              </span>
            )}
          </span>
          <span>{packet.arrives === null ? '—' : `${packet.arrives} ms`}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Eight packets at once (REQ-660). The engine sends every packet on an empty
 * link, so the burst is worked out by the simulator's link queue itself.
 */
function BurstCard({ link }: { readonly link: LinkQosConfig }) {
  const t = useT();
  const [guess, setGuess] = useState<number | null>(null);
  const [queue, setQueue] = useState<(typeof BURST_QUEUES)[number]>(ASKED_QUEUE);
  const [ran, setRan] = useState<BurstLink | null>(null);
  const [first, setFirst] = useState<number | null>(null);
  const run = ran ? runBurst(ran) : null;
  const answered = first !== null;
  const send = () => {
    const next: BurstLink = {
      bandwidthBps: link.bandwidthBps ?? DEFAULT_BANDWIDTH_BPS,
      propagationDelayMs: link.propagationDelayMs ?? 0,
      queuePackets: queue,
    };
    setRan(next);
    setFirst((now) => now ?? runBurst(next).arrived);
  };
  const ready = guess !== null;
  const why = ran ? burstWhy(ran) : null;
  return (
    <>
      <section data-testid="link-qos-queue" style={{ ...LESSON_CARD, fontSize: 13 }}>
        <div style={LESSON_LABEL}>{t('2. Eight packets at once', '2. 8 個が同時に来たら')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>
          {t(
            `R2 sends one packet at a time. The others wait in the link’s queue, and a packet that finds the queue full is dropped. ${BURST_PACKETS} packets of ${BURST_PACKET_BYTES} bytes reach R2 at the same moment, and the queue holds ${ASKED_QUEUE}. How many get across? (Random loss is left out here.)`,
            `R2 が送り出せるのは一度に 1 個です。残りはリンクのキューで待ち、キューがいっぱいのときに来たパケットは捨てられます。${BURST_PACKET_BYTES} バイトのパケット ${BURST_PACKETS} 個が同時に R2 に着き、キューには ${ASKED_QUEUE} 個まで入ります。何個届くでしょう。（ここではランダムな損失は考えません。）`,
          )}
        </p>
        <Choices
          testId="link-qos-queue-guess"
          label={t('How many arrive', '届く個数')}
          options={[1, 4, 5, 8]}
          chosen={guess}
          {...(first === null ? {} : { answer: first })}
          revealed={answered}
          disabled={answered}
          onChoose={setGuess}
          show={(value) => value}
        />
        {answered ? (
          <div style={{ marginTop: 10 }}>
            <div style={{ marginBottom: 6 }}>{t('Places in the queue', 'キューに入る個数')}</div>
            <Choices
              testId="link-qos-queue-size"
              label={t('Places in the queue', 'キューに入る個数')}
              options={BURST_QUEUES}
              chosen={queue}
              revealed={false}
              disabled={false}
              onChoose={setQueue}
              show={(value) => value}
            />
          </div>
        ) : null}
        <button
          type="button"
          data-testid="link-qos-queue-send"
          disabled={!ready}
          onClick={send}
          style={{
            ...(ready ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
            marginTop: 10,
          }}
        >
          {ready
            ? t(`Send the burst of ${BURST_PACKETS}`, `${BURST_PACKETS} 個を一度に送る`)
            : t('Predict first', '先に予想を選んでください')}
        </button>
        {run && why ? (
          <>
            <BurstTimeline run={run} />
            <div
              role="status"
              data-testid="link-qos-queue-verdict"
              data-right={String(guess === first)}
              style={{ marginTop: 8, lineHeight: 1.7 }}
            >
              {/* The guess was about the first burst; later ones are for trying things out. */}
              {ran?.queuePackets === ASKED_QUEUE ? (
                <strong>
                  {guess === first
                    ? t('As you predicted. ', '予想どおりです。')
                    : t('Not what you predicted. ', '予想とちがいました。')}
                </strong>
              ) : null}
              {t(why.en, why.ja)}
            </div>
          </>
        ) : null}
      </section>
      {answered ? (
        <LessonChallenges lessonId="link-qos" challenges={linkQosChallenges(ran)} />
      ) : null}
    </>
  );
}

function DemoInner({
  topology,
  onQosChange,
}: {
  readonly topology: NetworkTopology;
  readonly onQosChange: (link: LinkQosConfig) => void;
}) {
  const t = useT();
  const { sendPacket, state, engine } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  // The first packet that arrived answers the question; later ones are for trying things out.
  const [answer, setAnswer] = useState<number | null>(null);
  const [askedOptions, setAskedOptions] = useState<number[] | null>(null);
  // Applying settings rebuilds the simulation engine a render or two later. A
  // packet sent in between went to the engine being replaced and showed no
  // result, so sending waits until the new engine is in place.
  const [applying, setApplying] = useState(false);
  useEffect(() => {
    setApplying(false);
  }, [engine]);
  useEffect(() => {
    if (!applying) return undefined;
    // Settings equal to the ones already on the link rebuild nothing.
    const timer = window.setTimeout(() => setApplying(false), 1500);
    return () => window.clearTimeout(timer);
  }, [applying]);
  const applyQos = (link: LinkQosConfig) => {
    setApplying(true);
    onQosChange(link);
  };
  const edge = useMemo(
    () => topology.edges.find((candidate) => candidate.id === 'e-r2-r3') ?? topology.edges[0],
    [topology.edges],
  );
  const link = edge?.data?.link ?? {};

  const sendOne = async () => {
    const packet = buildUdpPacket({
      srcNodeId: 'client-1',
      dstNodeId: 'server-1',
      srcIp: '10.0.0.10',
      dstIp: '10.0.4.10',
      srcPort: 49200,
      dstPort: 7777,
      srcMac: '02:00:00:00:00:10',
      dstMac: '02:00:00:00:00:20',
      payload: { layer: 'raw', data: 'x'.repeat(BURST_PACKET_BYTES - BURST_HEADER_BYTES) },
    });
    const id = `link-qos-${state.traces.length + 1}`;
    await sendPacket({
      ...packet,
      id,
      frame: {
        ...packet.frame,
        payload: {
          ...packet.frame.payload,
          totalLength: BURST_PACKET_BYTES,
        },
      },
    });
    const trace = engine.getState().traces.find((candidate) => candidate.packetId === id) ?? null;
    // The link as this send saw it, not as the fields read now.
    setMeasured({ trace, link });
    if (trace?.status === 'delivered' && answer === null) {
      setAnswer(packetTime(link).total);
      setAskedOptions(packetTimeOptions(link));
    }
  };

  const options = packetTimeOptions(link);
  const answered = answer !== null && !inFlight;
  const sending = measured !== null && inFlight;
  const ready = answer !== null || (guess !== null && options.includes(guess));
  const shown = sending ? null : measured;
  const delivered = shown?.trace?.status === 'delivered';
  const bandwidth = (link.bandwidthBps ?? DEFAULT_BANDWIDTH_BPS).toLocaleString('en-US');

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
      <LessonPanel
        defaultWidth={420}
        maxWidth={640}
        style={{
          borderLeft: '1px solid var(--netlab-border-subtle)',
          background: 'var(--netlab-bg-panel)',
          color: 'var(--netlab-text-primary)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 14 }}
        >
          <div data-testid="lesson-brief" style={{ fontSize: 13, lineHeight: 1.7 }}>
            <strong>
              {t('What the time to cross a link is made of', 'リンクを渡る時間の内訳')}
            </strong>
            {linkQosBrief(t).map((paragraph) => (
              <div key={paragraph}>{paragraph}</div>
            ))}
          </div>
          <section style={{ ...LESSON_CARD, fontSize: 13 }}>
            <div style={LESSON_LABEL}>{t('1. One packet', '1. パケット 1 個')}</div>
            {answered ? null : (
              <p style={{ margin: '0 0 8px', lineHeight: 1.6 }}>
                {t(
                  `The R2 → R3 link is set to ${bandwidth} bps with ${link.propagationDelayMs ?? 0} ms of propagation delay. How long does one ${BURST_PACKET_BYTES}-byte packet take to cross it?`,
                  `R2 → R3 のリンクの設定は、帯域 ${bandwidth} bps、伝搬遅延 ${link.propagationDelayMs ?? 0} ms です。${BURST_PACKET_BYTES} バイトのパケット 1 個は、何 ms で渡るでしょう。`,
                )}
              </p>
            )}
            <Choices
              testId="link-qos-guess"
              label={t('Time to cross the link', 'リンクを渡る時間')}
              options={askedOptions ?? options}
              chosen={guess}
              {...(answered && answer !== null ? { answer } : {})}
              revealed={answered}
              disabled={sending || answer !== null}
              onChoose={setGuess}
              show={(value) => `${value} ms`}
            />
            <div style={{ marginTop: 10 }}>
              <LessonPinned>
                <button
                  type="button"
                  data-testid="link-qos-burst"
                  onClick={() => void sendOne()}
                  disabled={applying || sending || !ready}
                  style={
                    applying || sending || !ready ? LESSON_TEAL_BUTTON_DISABLED : LESSON_TEAL_BUTTON
                  }
                >
                  {sending
                    ? t('Sending…', '送信中…')
                    : ready
                      ? t('Send one packet', 'パケットを 1 個送る')
                      : t('Predict first', '先に予想を選んでください')}
                </button>
              </LessonPinned>
            </div>
            {shown ? (
              <div style={{ marginTop: 10, lineHeight: 1.6 }}>
                {delivered && answered ? (
                  <strong data-testid="link-qos-verdict" data-right={String(guess === answer)}>
                    {guess === answer
                      ? t(`You predicted ${guess} ms: right.`, `予想は ${guess} ms。当たりです。`)
                      : t(
                          `You predicted ${guess} ms: it was ${answer} ms.`,
                          `予想は ${guess} ms。実際は ${answer} ms でした。`,
                        )}
                  </strong>
                ) : null}
                <div role="status" data-testid="link-qos-burst-result">
                  {burstOutcome(shown.trace, t)}
                </div>
                {delivered ? (
                  <div data-testid="link-qos-burst-breakdown" style={{ fontFamily: 'monospace' }}>
                    {burstBreakdown(shown.trace, t)}
                  </div>
                ) : null}
                <div
                  data-testid="link-qos-burst-settings"
                  style={{ color: 'var(--netlab-text-secondary)' }}
                >
                  {burstSettings(shown.link, t)}
                </div>
              </div>
            ) : null}
            {shown && delivered ? (
              <div data-testid="link-qos-worked" style={{ marginTop: 8, lineHeight: 1.7 }}>
                {linkQosWorked(shown.link, t).map((paragraph) => (
                  <div key={paragraph}>{paragraph}</div>
                ))}
              </div>
            ) : null}
          </section>
          {answered ? <BurstCard link={link} /> : null}
          <div>
            {edge && (
              // Re-read the fields whenever the link changes, including from the
              // advanced editor below.
              <QosFields key={JSON.stringify(link)} link={link} onQosChange={applyQos} />
            )}
            {/* The text form for the whole configuration stays, for a reader who
                already knows the grammar; a beginner uses the fields above. */}
            <details data-testid="link-qos-advanced" style={{ marginTop: 14 }}>
              <summary
                data-testid="link-qos-advanced-toggle"
                style={{ cursor: 'pointer', fontSize: 12 }}
              >
                {t('Advanced: every setting as text', '詳細設定 (上級者向け・テキストで編集)')}
              </summary>
              {edge && <LinkDetailPanel edge={edge} onQosChange={applyQos} />}
            </details>
          </div>
          {shown ? (
            <div>
              <TraceSummary holdUnreached />
              <PacketTimeline holdUnreached />
            </div>
          ) : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function LinkQosDemo() {
  const [topology, setTopology] = useState(() => buildTopology());

  return (
    <DemoShell
      title="Per-Link QoS"
      desc="How long one packet takes to cross a link, and what happens when eight arrive at once."
    >
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <DemoInner
            topology={topology}
            onQosChange={(link) => setTopology(updateQos(topology, link))}
          />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
