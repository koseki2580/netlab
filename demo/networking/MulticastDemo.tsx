import { useGalleryLocale, useT } from '../localeContext';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { diagramNoteRules } from '../course/courseDiagram';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { FailureProvider } from '../../src/simulation/FailureContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  ALL_ROUTERS,
  isIgmpTrace,
  MULTICAST_GROUP,
  MULTICAST_MAC,
  MULTICAST_PORT,
  MULTICAST_SWITCH,
  portLearned,
  lastSendOutcomes,
  multicastChallenges,
  multicastDiagramNotes,
  multicastLessonActions,
  multicastObservation,
  multicastOutcomeLine,
  multicastResult,
  traceToShow,
} from './multicastChallenges';

const VLAN_10 = 10;

export const MULTICAST_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'sender',
      type: 'client',
      position: { x: 160, y: 200 },
      data: {
        label: 'Sender',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.10.1',
        mac: '02:00:00:00:10:01',
      },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 360, y: 200 },
      data: {
        label: 'SW1',
        role: 'switch',
        layerId: 'l2',
        vlans: [
          { vlanId: 10, name: 'multicast-vlan' },
          { vlanId: 20, name: 'isolated-vlan' },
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
            accessVlan: 10,
          },
          {
            id: 'p4',
            name: 'fa0/4',
            macAddress: '02:00:00:10:00:04',
            vlanMode: 'access',
            accessVlan: 20,
          },
        ],
      },
    },
    {
      id: 'receiver-a',
      type: 'client',
      position: { x: 360, y: 360 },
      data: {
        label: 'Receiver-A',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.10.11',
        mac: '02:00:00:00:10:11',
      },
    },
    {
      id: 'receiver-b',
      type: 'client',
      position: { x: 540, y: 360 },
      data: {
        label: 'Receiver-B',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.10.12',
        mac: '02:00:00:00:10:12',
      },
    },
    {
      id: 'receiver-c',
      type: 'client',
      position: { x: 720, y: 360 },
      data: {
        label: 'Receiver-C',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.20.21',
        mac: '02:00:00:00:20:21',
      },
    },
  ],
  edges: [
    {
      id: 'e-sender',
      source: 'sender',
      target: 'switch-1',
      targetHandle: 'p1',
      type: 'smoothstep',
    },
    {
      id: 'e-ra',
      source: 'switch-1',
      target: 'receiver-a',
      sourceHandle: 'p2',
      type: 'smoothstep',
    },
    {
      id: 'e-rb',
      source: 'switch-1',
      target: 'receiver-b',
      sourceHandle: 'p3',
      type: 'smoothstep',
    },
    {
      id: 'e-rc',
      source: 'switch-1',
      target: 'receiver-c',
      sourceHandle: 'p4',
      type: 'smoothstep',
    },
  ],
  areas: [],
  routeTables: new Map(),
};

/**
 * Where the devices stand on a phone (REQ-611): the Sender above SW1 and the
 * three receivers in one row under it. Three to a row put Receiver-A on the
 * way of SW1's link to Receiver-B.
 */
export const MULTICAST_PHONE_POSITIONS: PhonePositions = {
  sender: { x: 125, y: 0 },
  'switch-1': { x: 125, y: 120 },
  'receiver-a': { x: 0, y: 250 },
  'receiver-b': { x: 125, y: 250 },
  'receiver-c': { x: 250, y: 250 },
};

/** Three rows of devices on a phone, each receiver with two lines of notes: a taller canvas keeps them legible. */
export const MULTICAST_NARROW_CANVAS_HEIGHT = 600;

/** The MAC a Leave Group is sent to: the all-routers group's. */
const ALL_ROUTERS_MAC = '01:00:5e:00:00:02';

/* ── Button styles ─────────────────────────────── */

const BTN_BASE: CSSProperties = {
  padding: '7px 12px',
  borderRadius: 6,
  border: '1px solid transparent',
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 12,
  fontWeight: 700,
};

const BTN_PRIMARY: CSSProperties = { ...BTN_BASE, background: '#0f766e', color: '#f0fdfa' };
const BTN_JOIN: CSSProperties = { ...BTN_BASE, background: '#065f46', color: '#d1fae5' };
const BTN_LEAVE: CSSProperties = { ...BTN_BASE, background: '#7f1d1d', color: '#fee2e2' };

/* ── Receiver info ──────────────────────────────── */

interface ReceiverInfo {
  id: string;
  label: string;
  portId: string;
  /** The SW1 port's name, as the snooping table lists it. */
  portName: string;
  vlanId: number;
  ip: string;
  mac: string;
}

const RECEIVERS: ReceiverInfo[] = [
  {
    id: 'receiver-a',
    label: 'A',
    portId: 'p2',
    portName: 'fa0/2',
    vlanId: VLAN_10,
    ip: '10.0.10.11',
    mac: '02:00:00:00:10:11',
  },
  {
    id: 'receiver-b',
    label: 'B',
    portId: 'p3',
    portName: 'fa0/3',
    vlanId: VLAN_10,
    ip: '10.0.10.12',
    mac: '02:00:00:00:10:12',
  },
  {
    id: 'receiver-c',
    label: 'C',
    portId: 'p4',
    portName: 'fa0/4',
    vlanId: 20,
    ip: '10.0.20.21',
    mac: '02:00:00:00:20:21',
  },
];

/** The last join or leave: its IGMP message, still travelling or come to rest. */
interface IgmpMessageSent {
  receiver: ReceiverInfo;
  join: boolean;
  /** The simulator has run it; before that, SW1's table cannot have changed. */
  run: boolean;
}

/* ── Educational captions ───────────────────────── */

function getCaption(joined: Set<string>, t: (en: string, ja: string) => string): string {
  const inVlan = ['receiver-a', 'receiver-b'];
  const joinedInVlan = inVlan.filter((r) => joined.has(r));
  const cJoined = joined.has('receiver-c');

  if (joinedInVlan.length === 0) {
    return cJoined
      ? t(
          'Receiver-C joined but is in VLAN 20 — VLAN isolates multicast. Traffic floods to all VLAN 10 ports (no snooping entries).',
          'Receiver-C は参加しましたが VLAN 20 にいます。マルチキャストは VLAN を越えません。スヌーピングの記録がないので、通信は VLAN 10 の全ポートに流れます。',
        )
      : t(
          'No receivers have joined. The switch has no snooping entries, so multicast is flooded to all ports in the same VLAN.',
          'まだ誰もグループに参加していません。スイッチにスヌーピングの記録がないので、マルチキャストは同じ VLAN の全ポートに流れます。',
        );
  }
  // What SW1 has learned, not what it will do with the next send: working
  // that out is the challenge.
  const who = joinedInVlan.map((r) => (r === 'receiver-a' ? 'A' : 'B')).join(', ');
  return t(
    `SW1 has a snooping entry for ${MULTICAST_GROUP} in VLAN 10 from: Receiver ${who}. Send, and see which ports the group frame goes out of.`,
    `SW1 のスヌーピング表には、VLAN 10 の ${MULTICAST_GROUP} について Receiver ${who} の参加記録があります。送って、グループのフレームがどのポートから出るか確かめてください。`,
  );
}

/** The engine's drop reasons on this page, in words (the code stays in parentheses). */
function dropGloss(reason: string | undefined): { en: string; ja: string } {
  switch (reason) {
    case 'not-group-member':
      return {
        en: 'the host has not joined the group, so it threw the copy away',
        ja: 'その機器はグループに参加していないので、コピーを自分で捨てました',
      };
    case 'no-egress-in-vlan':
      return {
        en: 'SW1 had no port in the VLAN to send the frame out of',
        ja: 'SW1 には、その VLAN でフレームを出すポートがありませんでした',
      };
    default:
      return { en: 'see the timeline', ja: 'タイムラインを見てください' };
  }
}

/* ── Inner demo ─────────────────────────────────── */

const CANVAS_SCOPE = '[data-testid="netlab-canvas"]';
// The timeline's and the hop details' heights: enough for every row of one copy.
const TRACE_PANE_HEIGHT = 320;
const INSPECTOR_PANE_HEIGHT = 320;

function MulticastDemoInner() {
  const t = useT();
  const locale = useGalleryLocale();
  const { engine, sendPacket, state } = useSimulation();
  const { topology } = useNetlabContext();
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<IgmpMessageSent | null>(null);

  // The same sends, joins and leaves the challenge tests call.
  const actions = useMemo(() => multicastLessonActions(engine, sendPacket), [engine, sendPacket]);

  // A join or leave sends its IGMP message through SW1 (REQ-611).
  const toggle = (receiver: ReceiverInfo) => {
    const join = !joined.has(receiver.id);
    actions.setMembership(receiver, join);
    setJoined((prev) => {
      const next = new Set(prev);
      if (join) next.add(receiver.id);
      else next.delete(receiver.id);
      return next;
    });
    const sent: IgmpMessageSent = { receiver, join, run: false };
    setMessage(sent);
    void actions
      .announce(receiver, join)
      .finally(() => setMessage((last) => (last === sent ? { ...sent, run: true } : last)));
  };

  // One datagram per VLAN-10 receiver, to trace the path to each.
  const sendMulticast = () => actions.send();

  // Nothing is sent until the learner presses Send (REQ-515).
  const observation = multicastObservation(state, topology);
  const currentTrace = state.traces.find((trace) => trace.packetId === state.currentTraceId);
  // Whatever is on the diagram, the lesson waits for it to arrive (REQ-608, REQ-611).
  const flying = useJourneyInFlight() && currentTrace !== undefined;
  const igmpFlying = flying && currentTrace !== undefined && isIgmpTrace(currentTrace);
  const sendFlying = flying && !igmpFlying;
  const messageFlying = igmpFlying || message?.run === false;
  const outcomes = sendFlying ? null : lastSendOutcomes(observation);
  // SW1's own table (REQ-636), the last message's change only once it has come to rest.
  const table = engine.getMulticastTableSnapshot(MULTICAST_SWITCH);
  const learned = new Set(RECEIVERS.filter((r) => portLearned(table, r)).map((r) => r.id));
  if (messageFlying && message) {
    if (message.join) learned.delete(message.receiver.id);
    else learned.add(message.receiver.id);
  }
  const result = multicastResult(outcomes);
  const received = outcomes?.some((o) => o.kind === 'received') ?? false;

  // Once per send: show a delivered copy, not the last copy snooping kept off a port (REQ-516).
  const deliveredId = traceToShow(outcomes);
  useEffect(() => {
    if (deliveredId) engine.selectTrace(deliveredId);
  }, [deliveredId, engine]);

  const activeTrace = state.currentTraceId
    ? (state.traces.find((t) => t.packetId === state.currentTraceId) ?? null)
    : null;

  // An IGMP message's end is said by its own line, and a send's waits for the packet.
  const lastHop =
    activeTrace && !isIgmpTrace(activeTrace) && !flying
      ? activeTrace.hops[activeTrace.hops.length - 1]
      : undefined;

  return (
    <LessonSplit>
      <LessonCanvas
        narrowHeight={MULTICAST_NARROW_CANVAS_HEIGHT}
        canvas={
          <>
            <style>
              {diagramNoteRules(
                multicastDiagramNotes(topology, outcomes, locale),
                CANVAS_SCOPE,
              ).join('\n')}
            </style>
            <NetlabCanvas holdUnreached />
          </>
        }
      >
        <LessonNote
          style={{
            // Bottom-left, in the corner the diagram leaves empty: at the top it
            // overlapped the diagram's frame and the devices were drawn smaller.
            // `top: 'auto'` keeps it read before the canvas on a phone.
            position: 'absolute',
            top: 'auto',
            bottom: 12,
            left: 12,
            padding: '10px 12px',
            borderRadius: 8,
            background: 'color-mix(in srgb, var(--netlab-bg-primary) 88%, transparent)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            color: 'var(--netlab-text-primary)',
            fontFamily: 'monospace',
            fontSize: 11,
            maxWidth: 340,
            backdropFilter: 'blur(8px)',
          }}
        >
          <div style={{ color: 'var(--netlab-text-primary)', fontWeight: 700, marginBottom: 4 }}>
            {t('Multicast Demo', 'マルチキャストのしくみ')}
          </div>
          <div>{getCaption(learned, t)}</div>
          <div style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}>
            {t('Click', '')}
            <strong>SW1</strong>
            {t(
              ' to inspect the multicast snooping table in the detail panel.',
              ' を押すと、詳細パネルでマルチキャストのスヌーピング表が見られます。',
            )}
          </div>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel
        defaultWidth={420}
        maxWidth={680}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        {/* One column the sidebar scrolls: the controls and goals keep their height, and the
            timeline and hop details below keep a readable one (REQ-516), as in the VLAN lesson. */}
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
            {/* Status cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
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
                  {t('GROUP', 'グループ')}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    color: 'var(--netlab-accent-purple)',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  {MULTICAST_GROUP}
                </div>
                <div
                  data-testid="multicast-group-mac"
                  style={{
                    marginTop: 2,
                    color: 'var(--netlab-text-secondary)',
                    fontFamily: 'monospace',
                    fontSize: 10,
                  }}
                >
                  {MULTICAST_MAC}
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
                  {t('JOINED', '参加')}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    color:
                      joined.size > 0
                        ? 'var(--netlab-accent-green)'
                        : 'var(--netlab-text-secondary)',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                  }}
                >
                  {joined.size > 0
                    ? RECEIVERS.filter((r) => joined.has(r.id))
                        .map((r) => r.label)
                        .join(', ')
                    : t('none', 'なし')}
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
                  {t('RESULT', '結果')}
                </div>
                <div
                  data-testid="multicast-result"
                  style={{
                    marginTop: 4,
                    color: received ? 'var(--netlab-accent-green)' : 'var(--netlab-text-secondary)',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                  }}
                >
                  {sendFlying ? t('Sending…', '送っています…') : t(result.en, result.ja)}
                </div>
              </div>
            </div>

            {/* Receiver join/leave controls */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {RECEIVERS.map((r) => {
                const isJoined = joined.has(r.id);
                const isOtherVlan = r.vlanId !== VLAN_10;
                return (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 11,
                        color: isOtherVlan
                          ? 'var(--netlab-accent-orange)'
                          : 'var(--netlab-text-primary)',
                        width: 100,
                      }}
                    >
                      {r.label} (VLAN {r.vlanId})
                    </span>
                    <button
                      type="button"
                      data-testid={`multicast-membership-${r.label.toLowerCase()}`}
                      disabled={flying}
                      onClick={() => toggle(r)}
                      style={isJoined ? BTN_LEAVE : BTN_JOIN}
                    >
                      {isJoined
                        ? t(`Leave ${MULTICAST_GROUP}`, `${MULTICAST_GROUP} から離脱`)
                        : t(`Join ${MULTICAST_GROUP}`, `${MULTICAST_GROUP} に参加`)}
                    </button>
                  </div>
                );
              })}
            </div>

            <SnoopingTable learned={learned} message={message} messageFlying={messageFlying} />

            {/* Send button */}
            <button
              type="button"
              data-testid="multicast-send"
              disabled={flying}
              onClick={() => void sendMulticast()}
              style={BTN_PRIMARY}
            >
              {t(
                `Send multicast UDP to ${MULTICAST_GROUP}:${MULTICAST_PORT}`,
                `${MULTICAST_GROUP}:${MULTICAST_PORT} へマルチキャスト UDP を送る`,
              )}
            </button>

            {outcomes ? (
              <ul
                aria-label={t('What the last send did', '直前の送信の結果')}
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: 'none',
                  display: 'grid',
                  gap: 4,
                  fontSize: 11,
                  fontFamily: 'monospace',
                }}
              >
                {outcomes.map((outcome) => {
                  const line = multicastOutcomeLine(outcome);
                  return (
                    <li
                      key={outcome.receiver}
                      data-testid={`multicast-outcome-${outcome.label.replace(/^Receiver-/, '').toLowerCase()}`}
                      style={{
                        color:
                          outcome.kind === 'received'
                            ? 'var(--netlab-accent-green)'
                            : outcome.kind === 'stopped'
                              ? 'var(--netlab-accent-orange)'
                              : 'var(--netlab-text-secondary)',
                      }}
                    >
                      {t(line.en, line.ja)}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <div
              style={{
                fontSize: 11,
                color: 'var(--netlab-text-secondary)',
                fontFamily: 'monospace',
              }}
            >
              {!outcomes && lastHop?.event === 'drop'
                ? t(
                    `Dropped: ${dropGloss(lastHop.reason).en} (${lastHop.reason ?? ''})`,
                    `捨てられました：${dropGloss(lastHop.reason).ja}（${lastHop.reason ?? ''}）`,
                  )
                : t(
                    'Use Join/Leave to control IGMP snooping entries, then send multicast to see the effect.',
                    '参加・離脱で IGMP スヌーピングの記録を変えてから、マルチキャストを送って違いを見てください。',
                  )}
            </div>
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
            {/* From the start: goals reached by what the engine did with the last send. */}
            <LessonChallenges
              lessonId="multicast"
              pending={sendFlying}
              challenges={multicastChallenges(multicastObservation(state, topology))}
            />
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

/** SW1's snooping table as the simulator has it, and the last IGMP message (REQ-611, REQ-636). */
function SnoopingTable({
  learned,
  message,
  messageFlying,
}: {
  learned: ReadonlySet<string>;
  message: IgmpMessageSent | null;
  messageFlying: boolean;
}) {
  const t = useT();
  const vlans = [...new Set(RECEIVERS.map((r) => r.vlanId))].flatMap((vlanId) => {
    const ports = RECEIVERS.filter((r) => r.vlanId === vlanId && learned.has(r.id)).map(
      (r) => r.portName,
    );
    return ports.length > 0 ? [{ vlanId, ports }] : [];
  });
  const name = message ? `Receiver-${message.receiver.label}` : '';
  const kind = message?.join
    ? { en: 'IGMP Membership Report', ja: 'IGMP 参加報告（Membership Report）' }
    : { en: 'IGMP Leave Group', ja: 'IGMP 離脱（Leave Group）' };
  const to = message?.join
    ? `${MULTICAST_GROUP} (${MULTICAST_MAC})`
    : `${ALL_ROUTERS} (${ALL_ROUTERS_MAC})`;
  const port = message?.receiver.portName ?? '';
  const rest =
    message?.receiver.vlanId === VLAN_10
      ? {
          en: ' SW1 still passes the message on in VLAN 10; a host that has not joined ignores it.',
          ja: ' SW1 はこのメッセージも VLAN 10 へ流し、参加していない機器はそれを無視します。',
        }
      : {
          en: ` No other port is in VLAN ${message?.receiver.vlanId ?? ''}, so it goes no further.`,
          ja: ` VLAN ${message?.receiver.vlanId ?? ''} にはほかのポートがないので、ここで止まります。`,
        };
  return (
    <div
      data-testid="multicast-snooping"
      style={{
        padding: 10,
        borderRadius: 8,
        border: '1px solid #1f2937',
        fontFamily: 'monospace',
        fontSize: 11,
        display: 'grid',
        gap: 4,
      }}
    >
      <div style={{ fontSize: 10, color: 'var(--netlab-text-secondary)' }}>
        {t('SW1 SNOOPING TABLE', 'SW1 のスヌーピング表')}
      </div>
      {vlans.length === 0 ? (
        <div
          data-testid="multicast-snooping-empty"
          style={{ color: 'var(--netlab-text-secondary)' }}
        >
          {t(
            'No entry: SW1 floods a group frame to every port of its VLAN.',
            '記録なし。SW1 はグループのフレームを同じ VLAN の全ポートに流します。',
          )}
        </div>
      ) : (
        vlans.map((row) => (
          <div key={row.vlanId} data-testid="multicast-snooping-row">
            {`VLAN ${row.vlanId} · ${MULTICAST_GROUP} (${MULTICAST_MAC}) → ${row.ports.join(', ')}`}
          </div>
        ))
      )}
      {message && (
        <div
          data-testid="multicast-igmp-line"
          role="status"
          style={{ marginTop: 4, color: 'var(--netlab-text-primary)', lineHeight: 1.5 }}
        >
          {messageFlying
            ? t(
                `${name} sends an ${kind.en} to ${to}… watch it reach SW1.`,
                `${name} が ${to} へ ${kind.ja} を送っています…SW1 に届くところを見てください。`,
              )
            : message.join
              ? t(
                  `${kind.en} from ${name} to ${to}: SW1 read it on ${port} and added ${port} to its snooping table for the group.${rest.en}`,
                  `${name} から ${to} への ${kind.ja}：SW1 は ${port} でこれを読み、スヌーピング表のこのグループに ${port} を加えました。${rest.ja}`,
                )
              : t(
                  `${kind.en} from ${name} to ${to}: SW1 read it on ${port} and removed ${port} from its snooping table for the group.${rest.en}`,
                  `${name} から ${to} への ${kind.ja}：SW1 は ${port} でこれを読み、スヌーピング表のこのグループから ${port} を外しました。${rest.ja}`,
                )}
        </div>
      )}
    </div>
  );
}

/** The lesson's network, its devices placed for a phone on a narrow screen (REQ-611). */
function MulticastNetwork() {
  const phone = usePhoneTopology(MULTICAST_TOPOLOGY, MULTICAST_PHONE_POSITIONS);
  return (
    <NetlabProvider key={phone.layout} topology={phone.topology}>
      <FailureProvider>
        <SimulationProvider autoRecompute>
          <MulticastDemoInner />
        </SimulationProvider>
      </FailureProvider>
    </NetlabProvider>
  );
}

/* ── Wrapper ────────────────────────────────────── */

export default function MulticastDemo() {
  return (
    <DemoShell
      title="IGMPv2 Multicast Snooping"
      desc="L2 multicast forwarding with IGMP snooping — join/leave groups and observe VLAN-scoped delivery"
    >
      <MulticastNetwork />
    </DemoShell>
  );
}
