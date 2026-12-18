import { useT } from '../localeContext';
import { useState, type CSSProperties } from 'react';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { FailureProvider, useFailure } from '../../src/simulation/FailureContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { FailureState } from '../../src/types/failure';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { LessonChallenges } from '../components/LessonChallenges';
import { vlanChallenges, vlanLessonActions, vlanObservation } from './vlanChallenges';
import { useViewport } from '../../src/utils/useViewport';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';

const TRUNK_EDGE_ID = 'e-trunk';
// The timeline's and the hop details' heights: enough for several rows and the 802.1Q row (REQ-490).
const TRACE_PANE_HEIGHT = 380;
const INSPECTOR_PANE_HEIGHT = 380;

const VLAN_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'host-a1',
      type: 'client',
      position: { x: 80, y: 80 },
      data: {
        label: 'A1',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.10.11',
        mac: '02:00:00:00:10:11',
      },
    },
    {
      id: 'host-a2',
      type: 'client',
      position: { x: 80, y: 180 },
      data: {
        label: 'A2',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.10.12',
        mac: '02:00:00:00:10:12',
      },
    },
    {
      id: 'host-b1',
      type: 'client',
      position: { x: 80, y: 320 },
      data: {
        label: 'B1',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.20.21',
        mac: '02:00:00:00:20:21',
      },
    },
    {
      id: 'host-b2',
      type: 'client',
      position: { x: 80, y: 420 },
      data: {
        label: 'B2',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.20.22',
        mac: '02:00:00:00:20:22',
      },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 360, y: 250 },
      data: {
        label: 'SW1',
        role: 'switch',
        layerId: 'l2',
        vlans: [
          { vlanId: 10, name: 'users' },
          { vlanId: 20, name: 'servers' },
        ],
        ports: [
          {
            id: 'p1',
            name: 'fa0/1',
            macAddress: '02:00:00:10:00:01',
            vlanMode: 'access',
            accessVlan: 10,
          },
          {
            id: 'p2',
            name: 'fa0/2',
            macAddress: '02:00:00:10:00:02',
            vlanMode: 'access',
            accessVlan: 10,
          },
          {
            id: 'p3',
            name: 'fa0/3',
            macAddress: '02:00:00:10:00:03',
            vlanMode: 'access',
            accessVlan: 20,
          },
          {
            id: 'p4',
            name: 'fa0/4',
            macAddress: '02:00:00:10:00:04',
            vlanMode: 'access',
            accessVlan: 20,
          },
          {
            id: 'p24',
            name: 'fa0/24',
            macAddress: '02:00:00:10:00:24',
            vlanMode: 'trunk',
            trunkAllowedVlans: [10, 20],
            nativeVlan: 1,
          },
        ],
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 680, y: 250 },
      data: {
        label: 'R1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '192.0.2.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
            subInterfaces: [
              {
                id: 'eth0.10',
                parentInterfaceId: 'eth0',
                vlanId: 10,
                ipAddress: '10.0.10.1',
                prefixLength: 24,
              },
              {
                id: 'eth0.20',
                parentInterfaceId: 'eth0',
                vlanId: 20,
                ipAddress: '10.0.20.1',
                prefixLength: 24,
              },
            ],
          },
        ],
        staticRoutes: [
          { destination: '10.0.10.0/24', nextHop: 'direct' },
          { destination: '10.0.20.0/24', nextHop: 'direct' },
          { destination: '192.0.2.0/24', nextHop: 'direct' },
        ],
      },
    },
  ],
  edges: [
    { id: 'e-a1', source: 'host-a1', target: 'switch-1', targetHandle: 'p1', type: 'smoothstep' },
    { id: 'e-a2', source: 'host-a2', target: 'switch-1', targetHandle: 'p2', type: 'smoothstep' },
    { id: 'e-b1', source: 'host-b1', target: 'switch-1', targetHandle: 'p3', type: 'smoothstep' },
    { id: 'e-b2', source: 'host-b2', target: 'switch-1', targetHandle: 'p4', type: 'smoothstep' },
    {
      id: TRUNK_EDGE_ID,
      source: 'switch-1',
      target: 'router-1',
      sourceHandle: 'p24',
      targetHandle: 'eth0',
      type: 'smoothstep',
    },
  ],
  areas: [],
  routeTables: new Map(),
};

export const VLAN_DEMO_TOPOLOGY = VLAN_TOPOLOGY;

/**
 * On a phone: VLAN 10 down the left, VLAN 20 down the right, SW1 between them
 * and R1 under it, so no link passes through a device it does not connect
 * (REQ-665). Three to a row drew A1's and B1's links through A2.
 */
export const VLAN_PHONE_POSITIONS: PhonePositions = {
  'host-a1': { x: 0, y: 0 },
  'host-a2': { x: 0, y: 110 },
  'host-b1': { x: 250, y: 0 },
  'host-b2': { x: 250, y: 110 },
  'switch-1': { x: 125, y: 110 },
  'router-1': { x: 125, y: 220 },
};
/**
 * Three rows of devices (SW1's five links leave no clean way in two), drawn
 * above the zoom buttons: at 350 the names and addresses were 7.4px (TC-721).
 */
const PHONE_CANVAS_HEIGHT = 380;

const BTN_BASE: CSSProperties = {
  padding: '7px 12px',
  borderRadius: 6,
  border: '1px solid transparent',
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 12,
  fontWeight: 700,
};

const BTN_PRIMARY: CSSProperties = {
  ...BTN_BASE,
  background: '#0f766e',
  color: '#f0fdfa',
};

const BTN_SECONDARY: CSSProperties = {
  ...BTN_BASE,
  background: 'var(--netlab-bg-surface)',
  borderColor: 'var(--netlab-border)',
  color: 'var(--netlab-text-primary)',
};

const BTN_DANGER: CSSProperties = {
  ...BTN_BASE,
  background: '#7f1d1d',
  color: '#fee2e2',
};

const BTN_DISABLED: CSSProperties = {
  ...BTN_BASE,
  background: 'var(--netlab-bg-primary)',
  borderColor: '#1f2937',
  color: '#6b7280',
  cursor: 'not-allowed',
};

/**
 * Why the last packet was dropped, in words. The panel printed the engine's
 * code (`no-egress-in-vlan`) to a learner the lesson had not yet told what a
 * VLAN is.
 */
export function vlanDropWords(reason: string | undefined): { en: string; ja: string } {
  // REQ-350: the sender's question stays in its VLAN, so with the trunk down nobody answers.
  if (reason === 'arp-no-reply') {
    return {
      en: 'The sender asked (by ARP) for the router’s MAC address. Only devices in its own VLAN hear that question, and the router is reached only through the trunk, which is down. Nobody in this VLAN answered the ARP, so nothing was sent.',
      ja: '送り主は ARP で、ルータの MAC アドレスをたずねました。この問いが聞こえるのは同じ VLAN の機器だけで、ルータへはトランクを通るしかなく、そのトランクが切れています。この VLAN の中で ARP に答える機器がなく、何も送られませんでした。',
    };
  }
  if (reason === 'no-egress-in-vlan') {
    return {
      en: 'SW1 had no port in the packet’s VLAN to send it out of: the way to the router, the trunk, is down, so the packet could not leave its VLAN.',
      ja: 'SW1 には、このパケットの VLAN で送り出せるポートがありませんでした。ルータへの道であるトランクが切れているので、パケットは自分の VLAN から出られませんでした。',
    };
  }
  return {
    en: `The packet was dropped (code: ${reason ?? 'unknown'}).`,
    ja: `パケットは落ちました（コード: ${reason ?? '不明'}）。`,
  };
}

function VlanDemoInner() {
  const { topology } = useNetlabContext();
  const t = useT();
  const { engine, sendPacket, state, isRecomputing } = useSimulation();
  const { failureState, isEdgeDown, toggleEdge } = useFailure();
  // The failure state of the learner's last send: a goal counts only on a send the
  // learner made with the trunk as it is now, not on the re-send a trunk toggle makes (REQ-492).
  const [sentUnder, setSentUnder] = useState<FailureState | null>(null);
  const send = (src: string, dst: string) => {
    setSentUnder(failureState);
    void sendBetween(src, dst);
  };
  const { isNarrow } = useViewport();
  const trunkDown = isEdgeDown(TRUNK_EDGE_ID);

  // The same sends the challenge tests make (vlanLessonActions).
  const { sendBetween } = vlanLessonActions(engine, topology, sendPacket);

  // Nothing is sent until the learner presses a button: a result already on
  // screen when the lesson opened answered a question nobody had asked.

  const activeTrace = state.currentTraceId
    ? (state.traces.find((trace) => trace.packetId === state.currentTraceId) ?? null)
    : null;

  // How the send ended waits until the learner has seen the packet arrive (REQ-608).
  const sending = useJourneyInFlight() && activeTrace !== null;
  const lastHop = sending ? undefined : activeTrace?.hops[activeTrace.hops.length - 1];
  const headline = trunkDown
    ? t(
        'Trunk is down: the cable between SW1 and R1 carries nothing.',
        'トランクが切れています。SW1 と R1 の間のケーブルは何も運びません。',
      )
    : t(
        'Trunk is up. Router-on-a-stick can move traffic between VLAN 10 and VLAN 20.',
        'トランクはつながっています。ルータオンアスティック（1 本のトランクでルータにつなぎ、ルータが VLAN の間を中継するしくみ）で、VLAN 10 と VLAN 20 の間を通信できます。',
      );

  // The brief: over the canvas on a phone, where it is read before the
  // diagram; beside it in the panel on a wider screen. Floating over the
  // canvas there, it covered A1 and A2, and kept clear of them the diagram
  // was drawn below the size names and addresses can be read.
  const brief = (
    <>
      <div style={{ color: 'var(--netlab-text-primary)', fontWeight: 700, marginBottom: 4 }}>
        {t('VLAN Demo', 'VLAN のしくみ')}
      </div>
      <div
        data-testid="vlan-definitions"
        style={{ display: 'grid', gap: 4, marginBottom: 6, lineHeight: 1.5 }}
      >
        <div data-testid="vlan-define-vlan">
          {t(
            'VLAN (virtual LAN): one switch split into separate networks. A1 and A2 are in VLAN 10, B1 and B2 in VLAN 20; a frame stays inside its own VLAN.',
            'VLAN（仮想 LAN）：1 台のスイッチを、別々のネットワークに分けたもの。A1 と A2 は VLAN 10、B1 と B2 は VLAN 20 です。フレームは自分の VLAN の中だけを流れます。',
          )}
        </div>
        <div data-testid="vlan-define-access">
          {t(
            'An access port belongs to one VLAN and joins one device (fa0/1 to fa0/4 here). The device itself knows nothing of VLANs.',
            'アクセスポート（access port）：1 つの VLAN に属し、1 台の機器をつなぐポート（ここでは fa0/1〜fa0/4）。機器のほうは VLAN を知りません。',
          )}
        </div>
        <div data-testid="vlan-define-trunk">
          {t(
            'A trunk carries several VLANs over one cable, each frame tagged with its VLAN number (802.1Q). Here fa0/24 is the trunk to R1, carrying VLAN 10 and 20.',
            'トランク（trunk）：1 本のケーブルで複数の VLAN を運ぶポート。フレームごとに VLAN 番号の札（802.1Q タグ）を付けます。ここでは fa0/24 が R1 へのトランクで、VLAN 10 と 20 を運びます。',
          )}
        </div>
      </div>
      <div>{headline}</div>
      <div style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}>
        {t('Click', '')}
        <strong>SW1</strong>
        {t(
          ' to inspect access/trunk port VLANs and ',
          ' を押すとアクセス/トランクの各ポートの VLAN が、',
        )}
        <strong>R1</strong>
        {t(' to inspect sub-interfaces.', ' を押すとサブインタフェースが見られます。')}
      </div>
    </>
  );

  return (
    <LessonSplit>
      <LessonCanvas narrowHeight={PHONE_CANVAS_HEIGHT} canvas={<NetlabCanvas />}>
        {isNarrow ? (
          <LessonNote
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'color-mix(in srgb, var(--netlab-bg-primary) 88%, transparent)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              color: 'var(--netlab-text-primary)',
              fontFamily: 'monospace',
              fontSize: 11,
              maxWidth: 320,
              backdropFilter: 'blur(8px)',
            }}
          >
            {brief}
          </LessonNote>
        ) : null}
      </LessonCanvas>

      <LessonPanel
        defaultWidth={420}
        maxWidth={680}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        {/* One column the sidebar scrolls: the brief and goals keep their height, and the
            timeline and hop details below keep a readable one however long they are (REQ-490). */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
          <div
            style={{
              flexShrink: 0,
              padding: 12,
              borderBottom: '1px solid var(--netlab-bg-surface)',
              display: 'grid',
              gap: 10,
            }}
          >
            {isNarrow ? null : (
              <div
                data-testid="vlan-brief"
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  color: 'var(--netlab-text-primary)',
                  fontFamily: 'monospace',
                  fontSize: 11,
                }}
              >
                {brief}
              </div>
            )}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--netlab-bg-primary)',
                  border: '1px solid #1f2937',
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--netlab-text-secondary)',
                    fontFamily: 'monospace',
                  }}
                >
                  {t('TRUNK', 'トランク')}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    color: trunkDown ? 'var(--netlab-accent-red)' : 'var(--netlab-accent-green)',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                  }}
                >
                  {trunkDown ? t('DOWN', '切断') : t('UP', '接続')}
                </div>
              </div>

              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--netlab-bg-primary)',
                  border: '1px solid #1f2937',
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--netlab-text-secondary)',
                    fontFamily: 'monospace',
                  }}
                >
                  {t('LATEST RESULT', '直近の結果')}
                </div>
                <div
                  data-testid="vlan-latest-result"
                  style={{
                    marginTop: 4,
                    color:
                      lastHop?.event === 'drop'
                        ? 'var(--netlab-accent-red)'
                        : 'var(--netlab-accent-cyan)',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                  }}
                >
                  {sending
                    ? t('Sending…', '送っています…')
                    : activeTrace?.status === 'delivered'
                      ? t('DELIVERED', '届いた')
                      : activeTrace?.status === 'dropped'
                        ? t('DROPPED', '落ちた')
                        : (activeTrace?.status?.toUpperCase() ??
                          t('nothing sent yet', 'まだ送っていません'))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                data-testid="vlan-send-a1-a2"
                onClick={() => send('host-a1', 'host-a2')}
                style={BTN_PRIMARY}
              >
                {t('Send A1 → A2', 'A1 から A2 へ送る')}
              </button>
              <button
                type="button"
                data-testid="vlan-send-a1-b1"
                onClick={() => send('host-a1', 'host-b1')}
                style={BTN_PRIMARY}
              >
                {t('Send A1 → B1', 'A1 から B1 へ送る')}
              </button>
              <button
                type="button"
                data-testid="vlan-break-trunk"
                onClick={() => toggleEdge(TRUNK_EDGE_ID)}
                disabled={trunkDown}
                style={trunkDown ? BTN_DISABLED : BTN_DANGER}
              >
                {t('Break trunk', 'トランクを切る')}
              </button>
              <button
                type="button"
                onClick={() => toggleEdge(TRUNK_EDGE_ID)}
                disabled={!trunkDown}
                style={!trunkDown ? BTN_DISABLED : BTN_SECONDARY}
              >
                {t('Restore trunk', 'トランクを戻す')}
              </button>
            </div>

            <div
              style={{
                fontSize: 11,
                color: 'var(--netlab-text-secondary)',
                fontFamily: 'monospace',
              }}
            >
              {isRecomputing &&
                t(
                  'Recomputing last packet after topology failure change...',
                  '構成の変化を受けて、直前のパケットを計算し直しています…',
                )}
              {!isRecomputing && lastHop?.event === 'drop' && (
                <span data-testid="vlan-drop-words">
                  {t(vlanDropWords(lastHop.reason).en, vlanDropWords(lastHop.reason).ja)}
                </span>
              )}
              {!isRecomputing &&
                lastHop?.event !== 'drop' &&
                t(
                  'Send traffic inside one VLAN or across VLANs to compare forwarding paths.',
                  '同じ VLAN の中と、VLAN をまたいで送り、転送の経路を比べてみてください。',
                )}
            </div>
            {/* Goals from the start; each is reached only by what the engine did with the last send. */}
            <LessonChallenges
              lessonId="vlan"
              pending={sending}
              challenges={vlanChallenges(
                vlanObservation(state, topology, trunkDown, sentUnder === failureState),
              )}
            />
          </div>

          <div
            style={{
              flex: '1 0 auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: 12,
            }}
          >
            {/* Its status says how the send ended: in-progress until the packet rests. */}
            <TraceSummary holdUnreached />

            <div
              style={{
                flex: `1 0 ${TRACE_PANE_HEIGHT}px`,
                height: TRACE_PANE_HEIGHT,
                background: 'var(--netlab-bg-panel)',
                border: '1px solid var(--netlab-border-subtle)',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <PacketTimeline holdUnreached />
            </div>

            <div style={{ flex: `1 0 ${INSPECTOR_PANE_HEIGHT}px`, height: INSPECTOR_PANE_HEIGHT }}>
              <HopInspector holdUnreached />
            </div>
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function VlanDemo() {
  const phone = usePhoneTopology(VLAN_TOPOLOGY, VLAN_PHONE_POSITIONS);
  return (
    <DemoShell
      title="VLAN (802.1Q)"
      desc="Access/trunk segmentation with router-on-a-stick inter-VLAN routing"
    >
      <NetlabProvider key={phone.layout} topology={phone.topology}>
        <FailureProvider>
          <SimulationProvider autoRecompute>
            <VlanDemoInner />
          </SimulationProvider>
        </FailureProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
