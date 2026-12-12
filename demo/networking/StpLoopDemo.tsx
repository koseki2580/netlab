import { useT } from '../localeContext';
import { useMemo, useState, type CSSProperties } from 'react';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import {
  compareBridgeId,
  DEFAULT_BRIDGE_PRIORITY,
  formatBridgeId,
  makeBridgeId,
} from '../../src/layers/l2-datalink/stp/BridgeId';
import { computeStp } from '../../src/layers/l2-datalink/stp/computeStp';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology, SwitchPort } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { LESSON_CARD, lessonChoice } from '../components/lessonStyles';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { bpduExchange, STP_PRIORITIES, type Bpdu } from './stpBpdu';
import { isNeighborLookupHop } from '../../src/types/simulation';
import { LessonChallenges } from '../components/LessonChallenges';
import { stpChallenges, stpLessonActions, stpObservation } from './stpChallenges';

export type SwitchId = 'switch-a' | 'switch-b' | 'switch-c';
type HostId = 'host-a' | 'host-b' | 'host-c';

const INTER_SWITCH_EDGE_ID = 'e-bc';

export const DEFAULT_PRIORITIES: Record<SwitchId, number> = {
  'switch-a': 4096,
  'switch-b': DEFAULT_BRIDGE_PRIORITY,
  'switch-c': DEFAULT_BRIDGE_PRIORITY,
};

const DEFAULT_DISABLED_PORTS: Record<SwitchId, string[]> = {
  'switch-a': [],
  'switch-b': [],
  'switch-c': [],
};

const SWITCH_PORTS: Record<SwitchId, SwitchPort[]> = {
  'switch-a': [
    { id: 'ab', name: 'fa0/1', macAddress: '02:00:00:0a:00:01' },
    { id: 'ac', name: 'fa0/2', macAddress: '02:00:00:0a:00:02' },
    { id: 'ah', name: 'fa0/3', macAddress: '02:00:00:0a:00:03' },
  ],
  'switch-b': [
    { id: 'ba', name: 'fa0/1', macAddress: '02:00:00:0b:00:01' },
    { id: 'bc', name: 'fa0/2', macAddress: '02:00:00:0b:00:02' },
    { id: 'bh', name: 'fa0/3', macAddress: '02:00:00:0b:00:03' },
  ],
  'switch-c': [
    { id: 'ca', name: 'fa0/1', macAddress: '02:00:00:0c:00:01' },
    { id: 'cb', name: 'fa0/2', macAddress: '02:00:00:0c:00:02' },
    { id: 'ch', name: 'fa0/3', macAddress: '02:00:00:0c:00:03' },
  ],
};

const HOST_META: Record<
  HostId,
  { label: string; ip: string; mac: string; switchId: SwitchId; portId: string }
> = {
  'host-a': {
    label: 'Host A',
    ip: '10.0.0.11',
    mac: '02:00:00:aa:00:11',
    switchId: 'switch-a',
    portId: 'ah',
  },
  'host-b': {
    label: 'Host B',
    ip: '10.0.0.12',
    mac: '02:00:00:bb:00:12',
    switchId: 'switch-b',
    portId: 'bh',
  },
  'host-c': {
    label: 'Host C',
    ip: '10.0.0.13',
    mac: '02:00:00:cc:00:13',
    switchId: 'switch-c',
    portId: 'ch',
  },
};

const CARD_STYLE: CSSProperties = { ...LESSON_CARD, padding: '12px 14px' };

const SECTION_TITLE_STYLE: CSSProperties = {
  color: 'var(--netlab-text-secondary)',
  fontFamily: 'monospace',
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 1,
  marginBottom: 10,
  textTransform: 'uppercase',
};

const BUTTON_BASE: CSSProperties = {
  padding: '8px 12px',
  borderRadius: 7,
  border: '1px solid transparent',
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 12,
  fontWeight: 700,
};

const PRIMARY_BUTTON: CSSProperties = {
  ...BUTTON_BASE,
  background: 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)',
  color: 'var(--netlab-accent-green)',
};

const SECONDARY_BUTTON: CSSProperties = {
  ...BUTTON_BASE,
  background: 'var(--netlab-bg-primary)',
  borderColor: 'var(--netlab-border)',
  color: 'var(--netlab-text-primary)',
};

function roleColor(role: 'ROOT' | 'DESIGNATED' | 'BLOCKED' | 'DISABLED'): string {
  switch (role) {
    case 'ROOT':
      return 'var(--netlab-accent-cyan)';
    case 'DESIGNATED':
      return 'var(--netlab-accent-green)';
    case 'BLOCKED':
      return '#ef4444';
    case 'DISABLED':
      return 'var(--netlab-text-secondary)';
    default:
      return 'var(--netlab-text-primary)';
  }
}

/**
 * The three-switch triangle with these bridge priorities and disabled ports
 * (also the RSTP lesson's). Switch A stands at the top and B and C below it at
 * either side: the canvas routes links at right angles, and placed this way
 * each of the three links takes its own route, so each blocked link carries
 * its own mark.
 */
export function buildTopology(
  priorities: Record<SwitchId, number>,
  disabledPortIds: Record<SwitchId, string[]>,
): NetworkTopology {
  return {
    nodes: [
      {
        id: 'host-a',
        type: 'client',
        position: { x: 300, y: 0 },
        data: {
          label: HOST_META['host-a'].label,
          role: 'client',
          layerId: 'l7',
          ip: HOST_META['host-a'].ip,
          mac: HOST_META['host-a'].mac,
        },
      },
      {
        id: 'host-b',
        type: 'client',
        position: { x: 80, y: 450 },
        data: {
          label: HOST_META['host-b'].label,
          role: 'client',
          layerId: 'l7',
          ip: HOST_META['host-b'].ip,
          mac: HOST_META['host-b'].mac,
        },
      },
      {
        id: 'host-c',
        type: 'client',
        position: { x: 520, y: 450 },
        data: {
          label: HOST_META['host-c'].label,
          role: 'client',
          layerId: 'l7',
          ip: HOST_META['host-c'].ip,
          mac: HOST_META['host-c'].mac,
        },
      },
      {
        id: 'switch-a',
        type: 'switch',
        position: { x: 300, y: 130 },
        data: {
          label: 'Switch A',
          role: 'switch',
          layerId: 'l2',
          ports: SWITCH_PORTS['switch-a'],
          stpConfig: {
            priority: priorities['switch-a'],
            disabledPortIds: disabledPortIds['switch-a'],
          },
        },
      },
      {
        id: 'switch-b',
        type: 'switch',
        position: { x: 80, y: 300 },
        data: {
          label: 'Switch B',
          role: 'switch',
          layerId: 'l2',
          ports: SWITCH_PORTS['switch-b'],
          stpConfig: {
            priority: priorities['switch-b'],
            disabledPortIds: disabledPortIds['switch-b'],
          },
        },
      },
      {
        id: 'switch-c',
        type: 'switch',
        position: { x: 520, y: 300 },
        data: {
          label: 'Switch C',
          role: 'switch',
          layerId: 'l2',
          ports: SWITCH_PORTS['switch-c'],
          stpConfig: {
            priority: priorities['switch-c'],
            disabledPortIds: disabledPortIds['switch-c'],
          },
        },
      },
    ],
    edges: [
      { id: 'e-ah', source: 'host-a', target: 'switch-a', targetHandle: 'ah', type: 'smoothstep' },
      { id: 'e-bh', source: 'host-b', target: 'switch-b', targetHandle: 'bh', type: 'smoothstep' },
      { id: 'e-ch', source: 'host-c', target: 'switch-c', targetHandle: 'ch', type: 'smoothstep' },
      {
        id: 'e-ab',
        source: 'switch-a',
        target: 'switch-b',
        sourceHandle: 'ab',
        targetHandle: 'ba',
        type: 'smoothstep',
      },
      {
        id: 'e-ac',
        source: 'switch-a',
        target: 'switch-c',
        sourceHandle: 'ac',
        targetHandle: 'ca',
        type: 'smoothstep',
      },
      {
        id: INTER_SWITCH_EDGE_ID,
        source: 'switch-b',
        target: 'switch-c',
        sourceHandle: 'bc',
        targetHandle: 'cb',
        type: 'smoothstep',
      },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

/**
 * Tell the canvas what spanning tree did to each link. A link with a BLOCKED
 * port at either end works but carries no traffic — `blocked`; a link with a
 * disabled port at either end carries nothing at all — `down`. Everything
 * else is `up`. Without this the canvas drew the blocked link, the subject of
 * the lesson, exactly like the ones that forward.
 */
export function markSpanningTreeLinks(topology: NetworkTopology): NetworkTopology {
  const ports = computeStp(topology).ports;
  const roleAt = (nodeId: string, portId: string | null | undefined) =>
    portId ? ports.get(`${nodeId}:${portId}`)?.role : undefined;

  return {
    ...topology,
    edges: topology.edges.map((edge) => {
      const roles = [
        roleAt(edge.source, edge.sourceHandle),
        roleAt(edge.target, edge.targetHandle),
      ];
      const state = roles.includes('DISABLED')
        ? 'down'
        : roles.includes('BLOCKED')
          ? 'blocked'
          : 'up';
      return { ...edge, data: { ...(edge.data ?? {}), state } };
    }),
  };
}

/**
 * The topology as drawn before the learner has seen the election (REQ-610):
 * no link marked blocked, so the diagram does not answer the question the
 * lesson asks. A link with a shut port is still drawn down: the learner did that.
 */
export function hideElection(topology: NetworkTopology): NetworkTopology {
  return {
    ...topology,
    edges: topology.edges.map((edge) =>
      edge.data?.state === 'blocked' ? { ...edge, data: { ...edge.data, state: 'up' } } : edge,
    ),
  };
}

/** The triangle is four rows deep on a phone, and the key, zoom strip and overview stand over the canvas bottom: a taller canvas keeps it full size. */
export const STP_NARROW_CANVAS_HEIGHT = 640;

/**
 * Where the devices stand on a phone, by id: the same triangle, three columns
 * wide. Placed by hand rather than three to a row, which put Host C on the
 * B–C link.
 */
export const STP_PHONE_POSITIONS: PhonePositions = {
  'host-a': { x: 125, y: 0 },
  'switch-a': { x: 125, y: 120 },
  'switch-b': { x: 0, y: 240 },
  'switch-c': { x: 250, y: 240 },
  'host-b': { x: 0, y: 360 },
  'host-c': { x: 250, y: 360 },
};

export function buildStpDemoTopology(): NetworkTopology {
  return markSpanningTreeLinks(buildTopology(DEFAULT_PRIORITIES, DEFAULT_DISABLED_PORTS));
}

const NODE_LABELS: Record<string, string> = {
  'switch-a': 'Switch A',
  'switch-b': 'Switch B',
  'switch-c': 'Switch C',
  'host-a': HOST_META['host-a'].label,
  'host-b': HOST_META['host-b'].label,
  'host-c': HOST_META['host-c'].label,
};

/** The device at the far end of a switch port, by the name the canvas shows. */
function portNeighbourLabel(topology: NetworkTopology, switchId: string, portId: string): string {
  const edge = topology.edges.find(
    (candidate) =>
      (candidate.source === switchId && candidate.sourceHandle === portId) ||
      (candidate.target === switchId && candidate.targetHandle === portId),
  );
  if (!edge) return portId;
  const neighbourId = edge.source === switchId ? edge.target : edge.source;
  return NODE_LABELS[neighbourId] ?? neighbourId;
}

/**
 * The links spanning tree keeps out of forwarding, named by their two ends,
 * with the switch (or switches) whose port on that link is not forwarding.
 */
export function blockedLinks(topology: NetworkTopology): { label: string; blockedAt: string[] }[] {
  const ports = computeStp(topology).ports;
  const notForwarding = (nodeId: string, portId: string | null | undefined) => {
    const role = portId ? ports.get(`${nodeId}:${portId}`)?.role : undefined;
    return role === 'BLOCKED' || role === 'DISABLED';
  };
  const name = (nodeId: string) => NODE_LABELS[nodeId] ?? nodeId;

  return topology.edges
    .filter((edge) => edge.data?.state === 'blocked')
    .map((edge) => ({
      label: `${name(edge.source)} – ${name(edge.target)}`,
      blockedAt: [
        ...(notForwarding(edge.source, edge.sourceHandle) ? [name(edge.source)] : []),
        ...(notForwarding(edge.target, edge.targetHandle) ? [name(edge.target)] : []),
      ],
    }));
}

/** The switch the spanning tree elected root, by the name the canvas shows. */
function rootSwitchLabel(topology: NetworkTopology): string | null {
  const root = computeStp(topology).root;
  if (!root) return null;
  const node = topology.nodes.find((candidate) => {
    const ports = candidate.data.ports ?? [];
    return (
      candidate.data.role === 'switch' &&
      ports.length > 0 &&
      compareBridgeId(
        makeBridgeId(candidate.data.stpConfig?.priority ?? DEFAULT_BRIDGE_PRIORITY, ports),
        root,
      ) === 0
    );
  });
  return node ? (NODE_LABELS[node.id] ?? node.id) : null;
}

/**
 * The canvas brief (REQ-505), built from the spanning tree on screen: the
 * root, the link it blocks, the ping between the hosts at that link's ends
 * and the third switch that ping detours through. It read "Switch A … B – C"
 * whatever the learner had elected.
 */
export function stpCaption(topology: NetworkTopology): { en: string; ja: string } {
  const root = rootSwitchLabel(topology) ?? '—';
  const reelect = {
    en: 'Change a priority and the switches elect the root again.',
    ja: '優先度を変えると、スイッチはルートを選び直します。',
  };
  const blockedEdge = topology.edges.find((edge) => edge.data?.state === 'blocked');
  if (!blockedEdge) {
    return {
      en: `Root is ${root}. No link is blocked: a shut port has already broken the loop, so spanning tree has nothing left to block. ${reelect.en}`,
      ja: `ルートは ${root} です。遮断しているリンクはありません。止めたポートがすでにループを断っているので、スパニングツリーが遮断するものは残っていません。${reelect.ja}`,
    };
  }
  const ends = [blockedEdge.source, blockedEdge.target];
  const link = ends.map((id) => NODE_LABELS[id] ?? id).join(' – ');
  // The ping buttons are named by the hosts' letters, in A, B, C order.
  const ping = ends
    .map((id) => (NODE_LABELS[id] ?? id).replace('Switch ', ''))
    .sort()
    .join(' → ');
  const detourId = (['switch-a', 'switch-b', 'switch-c'] as SwitchId[]).find(
    (id) => !ends.includes(id),
  );
  const detour = detourId ? NODE_LABELS[detourId] : '—';
  return {
    en: `Root is ${root}, and spanning tree blocks the ${link} link. Press ${ping}: the blocked segment is not used; traffic detours through ${detour}. ${reelect.en}`,
    ja: `ルートは ${root} で、スパニングツリーは ${link} のリンクを遮断しています。${ping} を押すと、遮断された区間は使われず、${detour} を経由して迂回します。${reelect.ja}`,
  };
}

function StpStatusCard({ switchId, revealed }: { switchId: SwitchId; revealed: boolean }) {
  const t = useT();
  const { topology } = useNetlabContext();
  const node = topology.nodes.find((candidate) => candidate.id === switchId);
  if (node?.data.role !== 'switch') {
    return null;
  }

  const ports = node.data.ports ?? [];
  const bridgeId =
    ports.length > 0
      ? makeBridgeId(node.data.stpConfig?.priority ?? DEFAULT_BRIDGE_PRIORITY, ports)
      : null;
  const isRoot = Boolean(
    bridgeId && topology.stpRoot && compareBridgeId(bridgeId, topology.stpRoot) === 0,
  );

  return (
    <div style={CARD_STYLE}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div>
          <div
            style={{
              color: 'var(--netlab-text-primary)',
              fontFamily: 'monospace',
              fontWeight: 700,
            }}
          >
            {node.data.label}
          </div>
          <div
            data-testid={`stp-bridge-id-${switchId}`}
            style={{ color: 'var(--netlab-text-secondary)', fontFamily: 'monospace', fontSize: 12 }}
          >
            {t('Bridge ID', 'ブリッジ ID')} {bridgeId ? formatBridgeId(bridgeId) : '—'}
          </div>
        </div>
        <div
          style={{
            alignSelf: 'flex-start',
            padding: '4px 8px',
            borderRadius: 999,
            background: isRoot ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.12)',
            color: isRoot ? 'var(--netlab-accent-cyan)' : 'var(--netlab-text-primary)',
            fontFamily: 'monospace',
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          {/* The election is the lesson's question: "?" until the learner has seen it (REQ-610). */}
          {!revealed ? '?' : isRoot ? t('Root', 'ルート') : t('Non-root', 'ルート以外')}
        </div>
      </div>
      {ports.map((port) => {
        const runtime = topology.stpStates?.get(`${switchId}:${port.id}`);
        // DISABLED without being shut here: the port at the far end was.
        const linkDown =
          runtime?.role === 'DISABLED' &&
          !(node.data.stpConfig?.disabledPortIds ?? []).includes(port.id);
        return (
          <div
            key={port.id}
            data-testid={`stp-port-${port.id}`}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              padding: '6px 0',
              borderTop: '1px solid #1f2937',
              fontFamily: 'monospace',
              fontSize: 12,
            }}
          >
            <span style={{ color: 'var(--netlab-text-secondary)' }}>
              → {portNeighbourLabel(topology, switchId, port.id)}
            </span>
            {!revealed ? (
              <span style={{ color: 'var(--netlab-text-secondary)' }}>?</span>
            ) : (
              <span
                style={{ color: runtime ? roleColor(runtime.role) : 'var(--netlab-text-primary)' }}
              >
                {linkDown
                  ? `DISABLED (${t('link down', 'リンクダウン')})`
                  : runtime
                    ? `${runtime.role} (${runtime.state})`
                    : 'FORWARDING'}
                {runtime && (
                  <span
                    data-testid={`stp-port-cost-${port.id}`}
                    style={{
                      display: 'block',
                      color: 'var(--netlab-text-secondary)',
                      fontSize: 11,
                    }}
                  >
                    {/* The cost the goal explanations compare (REQ-506). */}
                    {Number.isFinite(runtime.rootPathCost)
                      ? t(
                          `root path cost ${runtime.rootPathCost}`,
                          `ルートパスコスト ${runtime.rootPathCost}`,
                        )
                      : t('no path to the root', 'ルートへの道なし')}
                  </span>
                )}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TracePanel({
  lastScenario,
  revealed,
}: {
  lastScenario: string | null;
  revealed: boolean;
}) {
  const t = useT();
  const { topology } = useNetlabContext();
  const { state, isRecomputing } = useSimulation();
  // How the ping ended waits until the learner has seen it arrive (REQ-608).
  const sending = useJourneyInFlight();
  const activeTrace = state.currentTraceId
    ? (state.traces.find((trace) => trace.packetId === state.currentTraceId) ?? null)
    : null;
  // The packet's own way: the ARP rows a first send carries are beside it.
  const hopLabels =
    activeTrace?.hops
      .filter((hop) => !isNeighborLookupHop(hop))
      .map((hop) => hop.nodeLabel)
      .filter((label, index, labels) => label !== labels[index - 1])
      .join(' → ') ?? t('No trace yet', 'まだ通信はありません');
  // Whichever link spanning tree blocks now — after a re-election that is no
  // longer necessarily B–C.
  const blockedEdgeIds = new Set(
    topology.edges.filter((edge) => edge.data?.state === 'blocked').map((edge) => edge.id),
  );
  const usedBlockedSegment =
    activeTrace?.hops.some(
      (hop) => hop.activeEdgeId !== undefined && blockedEdgeIds.has(hop.activeEdgeId),
    ) ?? false;
  const rootLabel = topology.stpRoot ? formatBridgeId(topology.stpRoot) : t('none', 'なし');
  const blocked = blockedLinks(topology);
  const blockedEnds = blocked
    .filter((link) => link.blockedAt.length > 0)
    .map((link) =>
      link.blockedAt.length > 1
        ? t('blocked at both ends', '両端で遮断')
        : t(`blocked at ${link.blockedAt[0]}'s end`, `${link.blockedAt[0]} 側で遮断`),
    )
    .join(', ');

  return (
    <div style={CARD_STYLE}>
      <div style={SECTION_TITLE_STYLE}>{t('Trace', '通信')}</div>
      <div
        data-testid="stp-last-flow"
        style={{
          color: 'var(--netlab-text-primary)',
          fontFamily: 'monospace',
          fontSize: 12,
          marginBottom: 6,
        }}
      >
        {/* A change to the switches clears the trace; the flow it came from
            goes with it, or "B → C" sat above "No trace yet". */}
        {t('Last flow', '直前の通信')}:{' '}
        {activeTrace ? (lastScenario ?? t('none', 'なし')) : t('none', 'なし')}
      </div>
      <div
        data-testid="stp-trace-path"
        style={{
          color: 'var(--netlab-text-primary)',
          fontFamily: 'monospace',
          fontSize: 12,
          lineHeight: 1.6,
        }}
      >
        {activeTrace && sending ? t('Sending…', '送っています…') : hopLabels}
      </div>
      <div
        data-testid="stp-root-bridge"
        style={{
          marginTop: 10,
          color: 'var(--netlab-text-secondary)',
          fontFamily: 'monospace',
          fontSize: 12,
        }}
      >
        {t('Root bridge', 'ルートブリッジ')}: {revealed ? rootLabel : '?'}
      </div>
      <div
        style={{
          marginTop: 6,
          color: 'var(--netlab-text-primary)',
          fontFamily: 'monospace',
          fontSize: 12,
        }}
      >
        <span data-testid="stp-blocked-link">
          {t('Blocked link', '遮断しているリンク')}:{' '}
          {!revealed
            ? '?'
            : blocked.length > 0
              ? blocked.map((link) => link.label).join(', ')
              : t('none', 'なし')}
        </span>
        {revealed && blockedEnds && (
          <span data-testid="stp-blocked-end">{t(` (${blockedEnds})`, `（${blockedEnds}）`)}</span>
        )}
      </div>
      <p
        data-testid="stp-loop-danger"
        style={{
          margin: '6px 0 0',
          color: 'var(--netlab-text-secondary)',
          fontSize: 12,
          lineHeight: 1.6,
        }}
      >
        {t(
          'Why block a link at all? The triangle is a loop: a broadcast frame would circle forever, one copy each way round, because an Ethernet frame has no TTL to stop it. Every host gets a fresh copy on each pass, and each new broadcast adds to the load until the links are full (a broadcast storm). Each switch would also see the same source MAC arrive on different ports, so its MAC table would keep flapping.',
          'なぜリンクを遮断するのか: 三角形はループなので、遮断しないとブロードキャストのフレームは左回りと右回りに 1 つずつ、いつまでも回り続けます。Ethernet のフレームには止める TTL がないからです。一周するたびに各ホストへ新しいコピーが届き、新しいブロードキャストが出るたびに回るフレームが増え、やがてリンクが埋まります（ブロードキャストストーム）。また、同じ送信元 MAC が別々のポートから届くため、各スイッチの MAC テーブルが書き換わり続けます（フラッピング）。',
        )}
      </p>
      {activeTrace && !sending && (
        <div
          data-testid="stp-blocked-segment"
          style={{
            marginTop: 6,
            color: usedBlockedSegment
              ? 'var(--netlab-accent-orange)'
              : 'var(--netlab-accent-green)',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          {t('Blocked segment used', '遮断した区間を使ったか')}:{' '}
          {usedBlockedSegment ? t('yes', 'はい') : t('no', 'いいえ')}
        </div>
      )}
      {activeTrace?.status && !sending && (
        <div
          data-testid="stp-trace-status"
          style={{
            marginTop: 6,
            color: 'var(--netlab-text-secondary)',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          {t('Trace status', '通信の状態')}:{' '}
          {activeTrace.status === 'delivered'
            ? t('delivered', '届いた')
            : activeTrace.status === 'dropped'
              ? t('dropped', '落ちた')
              : activeTrace.status}
        </div>
      )}
      {isRecomputing && (
        <div
          style={{
            marginTop: 6,
            color: 'var(--netlab-accent-yellow)',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          {t('Recomputing simulation…', 'シミュレーションを計算し直しています…')}
        </div>
      )}
    </div>
  );
}

/** The links a learner can predict spanning tree blocks, by the canvas's edge id (REQ-610). */
const LINK_CHOICES = [
  { id: 'e-ab', label: 'A – B' },
  { id: 'e-ac', label: 'A – C' },
  { id: 'e-bc', label: 'B – C' },
  { id: 'none', label: null },
] as const;

/** What the learner predicted and how far the BPDU exchange has been stepped, for one setting. */
export interface ElectionAsk {
  /** The priorities and shut ports this ask is for. */
  readonly setting: string;
  readonly root: SwitchId | null;
  readonly link: string | null;
  /** BPDUs shown so far; null before "Exchange BPDUs". */
  readonly shown: number | null;
  readonly done: boolean;
}

export function freshAsk(setting: string): ElectionAsk {
  return { setting, root: null, link: null, shown: null, done: false };
}

function bpduText(bpdu: Bpdu, t: (en: string, ja: string) => string): string {
  const fields = t(
    `root ID ${bpdu.rootId}, root path cost ${bpdu.cost}, sender ${bpdu.sender}`,
    `ルート ID ${bpdu.rootId}、ルートパスコスト ${bpdu.cost}、送り主 ${bpdu.sender}`,
  );
  const to = bpdu.to.join(', ');
  return bpdu.claim
    ? t(
        `${bpdu.from} → ${to} (claims to be root): ${fields}`,
        `${bpdu.from} → ${to}（自分がルートだと名乗る）: ${fields}`,
      )
    : `${bpdu.from} → ${to}: ${fields}`;
}

/**
 * Ask which switch becomes root and which link blocks, then step through the
 * BPDUs that decide it, then the result (REQ-610).
 */
function StpElectionCard({
  ask,
  onAsk,
  topology,
}: {
  ask: ElectionAsk;
  onAsk: (next: ElectionAsk) => void;
  /** The topology with the election marked, whether or not it is shown yet. */
  topology: NetworkTopology;
}) {
  const t = useT();
  const exchange = useMemo(() => bpduExchange(topology), [topology]);
  const rootLabel = exchange.root;
  const blockedEdge = topology.edges.find((edge) => edge.data?.state === 'blocked')?.id ?? 'none';
  const rootRight = ask.root !== null && NODE_LABELS[ask.root] === rootLabel;
  const linkRight = ask.link === blockedEdge;
  const linkWord = (choice: (typeof LINK_CHOICES)[number]) =>
    choice.label ?? t('no link', 'どのリンクも遮断しない');
  const shown = ask.shown ?? 0;
  const last = exchange.bpdus.length;
  const picked = ask.root !== null && ask.link !== null;

  return (
    <div style={CARD_STYLE} data-testid="stp-election">
      <div style={SECTION_TITLE_STYLE}>{t('Root election', 'ルートの選出')}</div>
      <p style={{ margin: '0 0 8px', fontSize: 12, lineHeight: 1.6 }}>
        {t(
          'Predict first, from the bridge IDs below: the lowest bridge ID becomes root, and one link of the loop stops forwarding.',
          '下のブリッジ ID から先に予想してください。ブリッジ ID のいちばん小さいスイッチがルートになり、ループのリンクのうち 1 本が転送をやめます。',
        )}
      </p>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
        {t('Which switch becomes root?', 'どのスイッチがルートになる？')}
      </div>
      <div
        role="radiogroup"
        aria-label={t('Which switch becomes root?', 'どのスイッチがルートになる？')}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
      >
        {(['switch-a', 'switch-b', 'switch-c'] as SwitchId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={ask.root === id}
            data-testid={`stp-predict-root-${id}`}
            disabled={ask.shown !== null}
            onClick={() => onAsk({ ...ask, root: id })}
            style={lessonChoice(ask.root === id)}
          >
            {NODE_LABELS[id]}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
        {t('Which link is blocked?', 'どのリンクが遮断される？')}
      </div>
      <div
        role="radiogroup"
        aria-label={t('Which link is blocked?', 'どのリンクが遮断される？')}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}
      >
        {LINK_CHOICES.map((choice) => (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={ask.link === choice.id}
            data-testid={`stp-predict-link-${choice.id.replace('e-', '')}`}
            disabled={ask.shown !== null}
            onClick={() => onAsk({ ...ask, link: choice.id })}
            style={lessonChoice(ask.link === choice.id)}
          >
            {linkWord(choice)}
          </button>
        ))}
      </div>
      {ask.shown === null ? (
        <button
          type="button"
          data-testid="stp-exchange"
          disabled={!picked}
          onClick={() => onAsk({ ...ask, shown: Math.min(1, last), done: last === 0 })}
          style={{ ...PRIMARY_BUTTON, opacity: picked ? 1 : 0.5 }}
        >
          {t('Exchange BPDUs', 'BPDU を交換する')}
        </button>
      ) : (
        <div>
          <p
            data-testid="stp-bpdu-note"
            style={{ margin: '0 0 6px', color: 'var(--netlab-text-secondary)', fontSize: 11 }}
          >
            {t(
              'The lesson’s illustration of the BPDUs (Bridge Protocol Data Units) the switches send; the simulator works the tree out without sending them.',
              'スイッチが送る BPDU（ブリッジどうしの制御メッセージ）を、レッスンが図解したものです。シミュレータは BPDU を送らずに木を計算しています。',
            )}
          </p>
          <ol
            data-testid="stp-bpdu-list"
            style={{
              margin: 0,
              paddingLeft: 18,
              display: 'grid',
              gap: 4,
              fontFamily: 'monospace',
              fontSize: 11,
              lineHeight: 1.5,
            }}
          >
            {exchange.bpdus.slice(0, ask.done ? last : shown).map((bpdu, index) => (
              <li key={index} data-testid="stp-bpdu">
                {bpduText(bpdu, t)}
              </li>
            ))}
          </ol>
          {!ask.done && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              <button
                type="button"
                data-testid="stp-bpdu-next"
                onClick={() => onAsk({ ...ask, shown: shown + 1, done: shown + 1 >= last })}
                style={PRIMARY_BUTTON}
              >
                {t('Next BPDU', '次の BPDU')}
              </button>
              <button
                type="button"
                data-testid="stp-bpdu-skip"
                onClick={() => onAsk({ ...ask, shown: last, done: true })}
                style={SECONDARY_BUTTON}
              >
                {t('Skip to the result', '結果へ進む')}
              </button>
            </div>
          )}
          {ask.done && (
            <div
              data-testid="stp-election-result"
              style={{ marginTop: 10, display: 'grid', gap: 4, fontSize: 12, lineHeight: 1.6 }}
            >
              <div data-testid="stp-verdict-root" data-right={String(rootRight)}>
                {`${rootRight ? '✓' : '✗'} `}
                {t(
                  `Root: ${rootLabel ?? '—'} (you predicted ${ask.root ? NODE_LABELS[ask.root] : '—'}). Every switch accepted its BPDU because its root ID was the lowest.`,
                  `ルート: ${rootLabel ?? '—'}（予想は ${ask.root ? NODE_LABELS[ask.root] : '—'}）。ルート ID がいちばん小さいので、どのスイッチもこの BPDU を受け入れました。`,
                )}
              </div>
              <div data-testid="stp-verdict-link" data-right={String(linkRight)}>
                {`${linkRight ? '✓' : '✗'} `}
                {t(
                  `Blocked: ${linkWord(LINK_CHOICES.find((c) => c.id === blockedEdge) ?? LINK_CHOICES[3])} (you predicted ${linkWord(LINK_CHOICES.find((c) => c.id === ask.link) ?? LINK_CHOICES[3])}).`,
                  `遮断: ${linkWord(LINK_CHOICES.find((c) => c.id === blockedEdge) ?? LINK_CHOICES[3])}（予想は ${linkWord(LINK_CHOICES.find((c) => c.id === ask.link) ?? LINK_CHOICES[3])}）。`,
                )}
              </div>
              {exchange.blocked.map((port) => {
                const tie = port.beatenBy.cost === port.ownCost;
                return (
                  <div key={`${port.at}-${port.toward}`} data-testid="stp-blocked-why">
                    {t(
                      `${port.at}’s port to ${port.toward} blocks: it hears ${port.toward}’s BPDU (root path cost ${port.beatenBy.cost}, sender ${port.beatenBy.sender}), better than what ${port.at} would send there (cost ${port.ownCost}, sender ${port.ownSender}) — ${tie ? 'the costs tie, so the lower sender bridge ID wins' : 'the lower root path cost wins'}.`,
                      `${port.at} の ${port.toward} 側のポートが遮断します。${port.toward} の BPDU（ルートパスコスト ${port.beatenBy.cost}、送り主 ${port.beatenBy.sender}）が、${port.at} がそこで送るもの（コスト ${port.ownCost}、送り主 ${port.ownSender}）より優れているからです — ${tie ? 'コストが同じなので、送り主のブリッジ ID が小さいほうが勝ちます' : 'ルートパスコストが小さいほうが勝ちます'}。`,
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StpLoopDemoInner({
  priorities,
  setPriorities,
  disabledPorts,
  setDisabledPorts,
  ask,
  onAsk,
  elected,
}: {
  ask: ElectionAsk;
  onAsk: (next: ElectionAsk) => void;
  /** The topology with the election marked, shown or not. */
  elected: NetworkTopology;
  priorities: Record<SwitchId, number>;
  setPriorities: React.Dispatch<React.SetStateAction<Record<SwitchId, number>>>;
  disabledPorts: Record<SwitchId, string[]>;
  setDisabledPorts: React.Dispatch<React.SetStateAction<Record<SwitchId, string[]>>>;
}) {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state } = useSimulation();
  const [lastScenario, setLastScenario] = useState<string | null>(null);
  // The same pings the challenge tests send: each keeps what the switches learned.
  const actions = stpLessonActions(engine, sendPacket, topology);
  const caption = stpCaption(topology);
  const revealed = ask.done;
  const sending = useJourneyInFlight();

  const runPing = async (srcNodeId: HostId, dstNodeId: HostId, label: string) => {
    setLastScenario(label);
    await actions.ping(srcNodeId, dstNodeId);
  };

  const updatePriority = (switchId: SwitchId, value: string) => {
    const parsed = Number(value);
    setPriorities((current) => ({
      ...current,
      [switchId]: Number.isFinite(parsed) ? parsed : DEFAULT_BRIDGE_PRIORITY,
    }));
  };

  const toggleDisabledPort = (switchId: SwitchId, portId: string) => {
    setDisabledPorts((current) => {
      const nextPorts = current[switchId].includes(portId)
        ? current[switchId].filter((candidate) => candidate !== portId)
        : [...current[switchId], portId];

      return {
        ...current,
        [switchId]: nextPorts,
      };
    });
  };

  return (
    <LessonSplit>
      <LessonCanvas
        style={{ flex: 1, position: 'relative' }}
        narrowHeight={STP_NARROW_CANVAS_HEIGHT}
        canvas={<NetlabCanvas />}
      >
        <LessonNote
          data-testid="stp-caption"
          style={{
            position: 'absolute',
            left: 16,
            bottom: 16,
            maxWidth: 360,
            padding: '12px 14px',
            borderRadius: 10,
            background: 'color-mix(in srgb, var(--netlab-bg-panel) 94%, transparent)',
            border: '1px solid var(--netlab-border)',
            color: 'var(--netlab-text-primary)',
            fontFamily: 'monospace',
            fontSize: 12,
            lineHeight: 1.6,
          }}
        >
          {revealed
            ? t(caption.en, caption.ja)
            : t(
                'Which switch becomes root, and which link will spanning tree block? Predict in the panel, then exchange BPDUs to find out.',
                'どのスイッチがルートになり、スパニングツリーはどのリンクを遮断するでしょうか？パネルで予想してから、BPDU を交換して確かめてください。',
              )}
        </LessonNote>
      </LessonCanvas>

      <LessonPanel defaultWidth={420} minWidth={320} maxWidth={560}>
        <div
          style={{
            height: '100%',
            overflowY: 'auto',
            background: 'var(--netlab-bg-primary)',
            borderLeft: '1px solid var(--netlab-bg-surface)',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <StpElectionCard ask={ask} onAsk={onAsk} topology={elected} />

          <div style={CARD_STYLE}>
            <div style={SECTION_TITLE_STYLE}>{t('Ping Controls', 'ping の操作')}</div>
            {!revealed && (
              <p
                data-testid="stp-ping-locked"
                style={{ margin: '0 0 8px', color: 'var(--netlab-text-secondary)', fontSize: 12 }}
              >
                {t(
                  'Predict the election above first; the pings follow the tree it builds.',
                  '先に上でルートの選出を予想してください。ping はその結果の木に沿って流れます。',
                )}
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                data-testid="stp-ping-ab"
                disabled={!revealed}
                style={{ ...PRIMARY_BUTTON, opacity: revealed ? 1 : 0.5 }}
                onClick={() => void runPing('host-a', 'host-b', 'A → B')}
              >
                A → B
              </button>
              <button
                type="button"
                data-testid="stp-ping-ac"
                disabled={!revealed}
                style={{ ...PRIMARY_BUTTON, opacity: revealed ? 1 : 0.5 }}
                onClick={() => void runPing('host-a', 'host-c', 'A → C')}
              >
                A → C
              </button>
              <button
                type="button"
                data-testid="stp-ping-bc"
                disabled={!revealed}
                style={{ ...PRIMARY_BUTTON, opacity: revealed ? 1 : 0.5 }}
                onClick={() => void runPing('host-b', 'host-c', 'B → C')}
              >
                B → C
              </button>
            </div>
          </div>

          <TracePanel lastScenario={lastScenario} revealed={revealed} />

          {/* From the start: a goal is reached only by a ping the engine forwarded,
              and ticked once the learner has seen it arrive (REQ-608). */}
          <LessonChallenges
            lessonId="stp"
            pending={sending}
            challenges={stpChallenges(stpObservation(state, topology))}
          />

          <div style={CARD_STYLE}>
            <div style={SECTION_TITLE_STYLE}>{t('Priorities', '優先度')}</div>
            <p
              data-testid="stp-election-rule"
              style={{
                margin: '0 0 10px',
                color: 'var(--netlab-text-secondary)',
                fontSize: 12,
                lineHeight: 1.6,
              }}
            >
              {t(
                'The lower bridge ID wins — priority first, then MAC. A bridge ID is priority/MAC, so on equal priorities the switch with the lower MAC becomes root: a tie with Switch A goes to Switch A.',
                'ブリッジ ID が小さいほうが勝ち — まず優先度で比べ、同じなら MAC アドレスで比べます。ブリッジ ID は「優先度/MAC」なので、優先度が同じなら MAC の小さいスイッチがルートになり、Switch A と同じ優先度なら Switch A が勝ちます。',
              )}
            </p>
            {(['switch-a', 'switch-b', 'switch-c'] as SwitchId[]).map((switchId) => (
              <label
                key={switchId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 10,
                  color: 'var(--netlab-text-primary)',
                  fontFamily: 'monospace',
                  fontSize: 12,
                }}
              >
                <span>{NODE_LABELS[switchId]}</span>
                {/* 802.1D-2004 priorities only: multiples of 4096 (REQ-609). */}
                <select
                  data-testid={`stp-priority-${switchId}`}
                  value={priorities[switchId]}
                  onChange={(event) => updatePriority(switchId, event.target.value)}
                  style={{
                    width: 112,
                    minHeight: 32,
                    background: 'var(--netlab-bg-primary)',
                    border: '1px solid var(--netlab-border)',
                    borderRadius: 6,
                    color: 'var(--netlab-text-primary)',
                    padding: '6px 8px',
                    fontFamily: 'monospace',
                    fontSize: 12,
                  }}
                >
                  {STP_PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button
              type="button"
              style={SECONDARY_BUTTON}
              onClick={() => {
                setPriorities(DEFAULT_PRIORITIES);
                setDisabledPorts(DEFAULT_DISABLED_PORTS);
              }}
            >
              {t('Reset STP Controls', 'STP の設定を戻す')}
            </button>
          </div>

          <div style={CARD_STYLE}>
            <div style={SECTION_TITLE_STYLE}>{t('Disable Ports', 'ポートを止める')}</div>
            {(['switch-a', 'switch-b', 'switch-c'] as SwitchId[]).map((switchId) => (
              <div key={switchId} style={{ marginBottom: 12 }}>
                <div
                  style={{
                    color: 'var(--netlab-text-primary)',
                    fontFamily: 'monospace',
                    fontSize: 12,
                    marginBottom: 6,
                  }}
                >
                  {NODE_LABELS[switchId]}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {SWITCH_PORTS[switchId].map((port) => (
                    <label
                      key={port.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'var(--netlab-text-secondary)',
                        fontFamily: 'monospace',
                        fontSize: 12,
                      }}
                    >
                      <input
                        type="checkbox"
                        data-testid={`stp-disable-port-${port.id}`}
                        checked={disabledPorts[switchId].includes(port.id)}
                        onChange={() => toggleDisabledPort(switchId, port.id)}
                      />
                      <span>
                        {NODE_LABELS[switchId]} → {portNeighbourLabel(topology, switchId, port.id)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <StpStatusCard switchId="switch-a" revealed={revealed} />
            <StpStatusCard switchId="switch-b" revealed={revealed} />
            <StpStatusCard switchId="switch-c" revealed={revealed} />
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function StpLoopDemo() {
  const [priorities, setPriorities] = useState<Record<SwitchId, number>>(DEFAULT_PRIORITIES);
  const [disabledPorts, setDisabledPorts] =
    useState<Record<SwitchId, string[]>>(DEFAULT_DISABLED_PORTS);
  const elected = useMemo(
    () => markSpanningTreeLinks(buildTopology(priorities, disabledPorts)),
    [priorities, disabledPorts],
  );
  // Every new setting asks again before the election is shown (REQ-610).
  const setting = JSON.stringify([priorities, disabledPorts]);
  const [asked, setAsked] = useState<ElectionAsk>(() => freshAsk(setting));
  const ask = asked.setting === setting ? asked : freshAsk(setting);
  const topology = useMemo(() => (ask.done ? elected : hideElection(elected)), [ask.done, elected]);
  const phone = usePhoneTopology(topology, STP_PHONE_POSITIONS);

  return (
    <DemoShell
      title="Spanning Tree"
      desc="Triangle of switches with live root election, blocked ports, and packet traces"
    >
      <NetlabProvider key={phone.layout} topology={phone.topology}>
        <SimulationProvider>
          <StpLoopDemoInner
            priorities={priorities}
            setPriorities={setPriorities}
            disabledPorts={disabledPorts}
            setDisabledPorts={setDisabledPorts}
            ask={ask}
            onAsk={setAsked}
            elected={elected}
          />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
