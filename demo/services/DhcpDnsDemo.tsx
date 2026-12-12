import { useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DhcpLeaseState } from '../../src/types/services';
import { useGalleryLocale, useT } from '../localeContext';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import {
  LESSON_CARD,
  LESSON_LABEL,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { dhcpFields, dhcpMessageOf } from './dhcpFields';
import type { DhcpMessage } from '../../src/types/packets';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  LessonStepBar,
  usePhoneTopology,
} from '../components/LessonPanel';
import { StepControls } from '../../src/components/simulation/StepControls';
import { useViewport } from '../../src/utils/useViewport';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import {
  atLastHop,
  dhcpClientNow,
  reached,
  shownStep,
  type ShownStep,
} from '../components/stateAtStep';
import type { PacketTrace } from '../../src/types/simulation';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  WEB_ADDRESS,
  WEB_NAME,
  dhcpDnsChallenges,
  dhcpDnsLessonActions,
  dhcpDnsObservation,
  type FetchBy,
} from './dhcpDnsChallenges';

const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'dhcp-client',
      type: 'client',
      position: { x: 120, y: 220 },
      data: {
        label: 'DHCP Client',
        role: 'client',
        layerId: 'l7',
        dhcpClient: { enabled: true },
      },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 360, y: 220 },
      data: {
        label: 'SW-1',
        role: 'switch',
        layerId: 'l2',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:10:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:10:00:01' },
          { id: 'p2', name: 'fa0/2', macAddress: '00:00:00:10:00:02' },
          { id: 'p3', name: 'fa0/3', macAddress: '00:00:00:10:00:03' },
        ],
      },
    },
    {
      id: 'dhcp-server',
      type: 'server',
      position: { x: 560, y: 60 },
      data: {
        label: 'DHCP Server',
        role: 'server',
        layerId: 'l7',
        ip: '192.168.1.1',
        dhcpServer: {
          leasePool: '192.168.1.100/30',
          subnetMask: '255.255.255.0',
          defaultGateway: '192.168.1.1',
          dnsServer: '192.168.1.53',
          leaseTime: 86400,
        },
      },
    },
    {
      id: 'dns-server',
      type: 'server',
      position: { x: 720, y: 220 },
      data: {
        label: 'DNS Server',
        role: 'server',
        layerId: 'l7',
        ip: '192.168.1.53',
        dnsServer: {
          zones: [{ name: 'web.example.com', address: '192.168.1.10' }],
        },
      },
    },
    {
      id: 'web-server',
      type: 'server',
      position: { x: 560, y: 380 },
      data: {
        label: 'Web Server',
        role: 'server',
        layerId: 'l7',
        ip: '192.168.1.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'dhcp-client', target: 'switch-1', targetHandle: 'p0' },
    { id: 'e2', source: 'switch-1', target: 'dhcp-server', sourceHandle: 'p1' },
    { id: 'e3', source: 'switch-1', target: 'dns-server', sourceHandle: 'p2' },
    { id: 'e4', source: 'switch-1', target: 'web-server', sourceHandle: 'p3' },
  ],
  areas: [],
  routeTables: new Map(),
};

/** The devices' names in Japanese (REQ-619e); the ids, which tests and traces use, stay. */
const JA_LABELS: Readonly<Record<string, string>> = {
  'dhcp-client': 'DHCP クライアント',
  'dhcp-server': 'DHCP サーバ',
  'dns-server': 'DNS サーバ',
  'web-server': 'Web サーバ',
};

export function localizedTopology(topology: NetworkTopology, locale: string): NetworkTopology {
  if (locale !== 'ja') return topology;
  return {
    ...topology,
    nodes: topology.nodes.map((node) =>
      JA_LABELS[node.id] ? { ...node, data: { ...node.data, label: JA_LABELS[node.id]! } } : node,
    ),
  };
}

/** The source addresses offered for "which source IP can the first message use?" (REQ-619a). */
export const SOURCE_CHOICES = ['0.0.0.0', '192.168.1.100', '255.255.255.255'] as const;
type SourceChoice = (typeof SOURCE_CHOICES)[number];

/** What each DHCP message means, in one line (REQ-619b). */
const MEANING: Record<DhcpMessage['messageType'], { en: string; ja: string }> = {
  DISCOVER: { en: '"is there a DHCP server?"', ja: '「DHCP サーバはいますか？」' },
  OFFER: { en: '"you can have this address"', ja: '「このアドレスをどうぞ」' },
  REQUEST: { en: '"I will take it"', ja: '「それをください」' },
  ACK: { en: '"it is yours to use"', ja: '「どうぞ使ってください」' },
  NAK: { en: '"you cannot have it"', ja: '「その住所は使えません」' },
};

// Each server has a column or a row of its own: in one column at x 600, the
// link from SW-1 to DHCP Server was drawn up through DNS Server's box.
export const DHCP_DNS_DEMO_TOPOLOGY = TOPOLOGY;

/**
 * What one press of ② ran, as the lesson tells it: look the name up, open a
 * connection, fetch the page. Worked out from the labels of the recorded
 * messages, so the summary can only say what the step control will show.
 */
export interface FetchStory {
  readonly lookedUp: boolean;
  readonly handshake: readonly string[];
  readonly asked: boolean;
  readonly answered: boolean;
}

export function fetchStory(labels: readonly (string | undefined)[]): FetchStory {
  const has = (label: string) => labels.includes(label);
  return {
    lookedUp: has('DNS QUERY') && has('DNS RESPONSE'),
    handshake: labels.filter(
      (label): label is string =>
        label === 'TCP SYN' || label === 'TCP SYN-ACK' || label === 'TCP ACK',
    ),
    asked: has('HTTP GET'),
    answered: has('HTTP 200'),
  };
}

/**
 * The address DHCP lent, drawn under the client where every other host shows
 * its own. The library draws a host's configured address, and this client has
 * none, so after ① the text said "it received 192.168.1.101" beside a box that
 * still showed nothing.
 */
export function leasedAddressCss(address: string): string {
  return (
    '[data-id="dhcp-client"] [data-testid="topology-node"]::after{' +
    `content:"${address.replace(/[^0-9.]/g, '')}";` +
    'position:absolute;top:100%;left:0;right:0;margin-top:3px;font-size:10px;' +
    'white-space:nowrap;color:var(--netlab-accent-green);}'
  );
}

/**
 * Words beside each device that ignored a copy of the broadcast. Like the
 * leased address, drawn by the lesson: the library draws no copy it did not
 * follow while a step is on screen.
 */
export function ignoredCopiesCss(ignored: readonly { nodeId: string; text: string }[]): string {
  return ignored
    .map(
      ({ nodeId, text }) =>
        `[data-id="${nodeId.replace(/[^a-z0-9-]/gi, '')}"] [data-testid="topology-node"]::before{` +
        `content:"${text.replace(/["\\\n{}<>]/g, '')}";` +
        'position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:6px;' +
        'padding:2px 6px;border-radius:4px;font-size:10px;white-space:nowrap;' +
        'color:var(--netlab-text-primary);background:var(--netlab-bg-elevated);' +
        'border:1px solid var(--netlab-accent-yellow);pointer-events:none;}',
    )
    .join('');
}

/** A device that got a copy of a flooded DHCP message and threw it away, and why. */
export interface IgnoredCopy {
  readonly nodeId: string;
  readonly why: 'not-a-server' | 'not-the-asker';
}

/**
 * The devices that heard the DHCP message on screen and ignored it, read from
 * the trace: the switch copies a broadcast out of every port, and the trace
 * records each copy it did not follow. The copies arrive with the message, so
 * they are marked once the step is past the switch, or when the whole journey
 * is drawn (no step yet). A trace drew only the one link to the DHCP server,
 * so the broadcast looked like a message to one device.
 */
export function broadcastIgnored({ trace, step }: ShownStep): IgnoredCopy[] {
  if (!trace?.label?.startsWith('DHCP')) return [];
  const flooded = trace.hops.findIndex((hop) => (hop.flood?.copies.length ?? 0) > 0);
  if (flooded < 0 || (step >= 0 && !reached(flooded + 1, step))) return [];
  const fromClient = trace.hops[0]?.nodeId === 'dhcp-client';
  return trace.hops[flooded]!.flood!.copies.filter((copy) => copy.outcome === 'discarded').map(
    (copy) => ({ nodeId: copy.toNodeId, why: fromClient ? 'not-a-server' : 'not-the-asker' }),
  );
}

/**
 * Whether the leased address may be shown at the step on screen. The engine
 * runs all four messages when ① is pressed, so the lease is known at
 * DISCOVER; it is shown only once the client is BOUND on screen (the ACK
 * delivered), or while ②'s messages, which come after, are on screen.
 */
export function leaseOnScreen(shown: ShownStep, hasAddress: boolean): boolean {
  if (!hasAddress) return false;
  const label = shown.trace?.label;
  if (!label?.startsWith('DHCP')) return true;
  return dhcpClientNow(label, atLastHop(shown), 'leased').state === 'BOUND';
}

/**
 * Whether DNS's answer may be shown at the step on screen: once DNS RESPONSE
 * has been delivered, or a later message of the press is on screen. A press
 * that sent no DNS message has its result at once.
 */
export function dnsAnswerOnScreen(
  traces: readonly PacketTrace[],
  shown: ShownStep,
  lookedUp: boolean,
): boolean {
  if (!lookedUp || !shown.trace) return true;
  const answer = traces.map((trace) => trace.label).lastIndexOf('DNS RESPONSE');
  const at = traces.indexOf(shown.trace);
  return at > answer || (at === answer && atLastHop(shown));
}

const CARD_STYLE: CSSProperties = {
  background: 'color-mix(in srgb, var(--netlab-bg-primary) 92%, transparent)',
  border: '1px solid var(--netlab-border-subtle)',
  borderRadius: 8,
  padding: '10px 12px',
  fontSize: 13,
  lineHeight: 1.7,
  color: 'var(--netlab-text-primary)',
};

const ROLE_STYLE: CSSProperties = { fontSize: 15, fontWeight: 700, marginBottom: 6 };

/** The step to press now is filled; the other one is an outline. */
function stepButtonStyle(emphasised: boolean, disabled: boolean): CSSProperties {
  return {
    padding: '8px 14px',
    borderRadius: 6,
    border: emphasised ? '1px solid transparent' : '1px solid var(--netlab-border)',
    background: emphasised ? 'var(--netlab-accent-blue)' : 'var(--netlab-bg-surface)',
    color: emphasised ? '#fff' : 'var(--netlab-text-primary)',
    fontSize: 14,
    fontWeight: 700,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
    marginBottom: 6,
  };
}

function DhcpDnsDemoInner() {
  const t = useT();
  const { isNarrow } = useViewport();
  const { engine, state, simulateDhcp, simulateDns, sendPacket } = useSimulation();
  const story = fetchStory(state.traces.map((trace) => trace.label));
  // What each button did, said in words beside the buttons. The answer used to
  // be only in a device's details, which a learner had to know to open.
  const [lease, setLease] = useState<DhcpLeaseState | null>(null);
  const [resolved, setResolved] = useState<{ name: string; address: string } | null>(null);
  // What ② asks for: the server's name (the usual way) or its address.
  const [fetchBy, setFetchBy] = useState<FetchBy>('name');
  const [fetchedBy, setFetchedBy] = useState<FetchBy>('name');
  const hasAddress = Boolean(lease?.assignedIp);
  const [sourceGuess, setSourceGuess] = useState<SourceChoice | null>(null);
  // Nothing about a message is said while its packet still travels (REQ-591, REQ-619c).
  const inFlight = useJourneyInFlight();
  const discover = state.traces.find((trace) => trace.label === 'DHCP DISCOVER');
  const discoverSource = discover && !inFlight ? (discover.hops[0]?.srcIp ?? null) : null;
  const shown = shownStep(state);
  const shownLabel = shown.trace?.label;
  // The DHCP message on screen, read from the packet recorded at the step (REQ-619b).
  const shownMessage =
    shownLabel?.startsWith('DHCP') && shown.step >= 0 ? dhcpMessageOf(state.selectedPacket) : null;
  const clientNow = shownLabel?.startsWith('DHCP')
    ? dhcpClientNow(shownLabel, atLastHop(shown), lease?.assignedIp ?? null)
    : null;
  // Each result once the message that produces it is on screen (REQ-476).
  const leaseShown = leaseOnScreen(shown, hasAddress);
  const answerShown = dnsAnswerOnScreen(state.traces, shown, story.lookedUp);
  // Everyone on the LAN hears a broadcast; who ignored it (REQ-475).
  const ignored = inFlight ? [] : broadcastIgnored(shown);
  const locale = useGalleryLocale();
  const labelOf = (nodeId: string) =>
    localizedTopology(TOPOLOGY, locale).nodes.find((node) => node.id === nodeId)?.data.label ??
    nodeId;
  const ignoredWhy = (why: IgnoredCopy['why']) =>
    why === 'not-a-server'
      ? t('ignored: not a DHCP server', '無視：DHCP サーバではない')
      : t('ignored: not the one who asked', '無視：頼んだ本人ではない');

  // A client takes a fresh port for each connection it opens.
  const nextPort = useRef(49152);
  // ① starts over and runs DHCP; ② looks the name up, opens a connection
  // (TCP's three messages), and only then asks for the page. The same actions
  // the challenge tests call; the step-through starts at the first message.
  const actions = dhcpDnsLessonActions(engine, { simulateDhcp, simulateDns, sendPacket }, nextPort);

  const handleRunDhcp = async () => {
    setResolved(null);
    setLease(await actions.getAddress());
  };

  const handleResolveAndFetch = () => {
    setFetchedBy(fetchBy);
    return actions.resolveAndFetch(setResolved, fetchBy);
  };

  const leaseExtras = [
    lease?.defaultGateway
      ? t(
          `default gateway (the way out) ${lease.defaultGateway}`,
          `デフォルトゲートウェイ（外への出口）${lease.defaultGateway}`,
        )
      : null,
    lease?.dnsServerIp
      ? t(`DNS server ${lease.dnsServerIp}`, `DNS サーバ ${lease.dnsServerIp}`)
      : null,
  ].filter((part): part is string => part !== null);

  return (
    <LessonSplit pinned>
      <LessonCanvas
        canvas={
          <>
            {leaseShown && lease?.assignedIp ? (
              <style>{leasedAddressCss(lease.assignedIp)}</style>
            ) : null}
            {ignored.length > 0 ? (
              <style>
                {ignoredCopiesCss(
                  ignored.map(({ nodeId, why }) => ({ nodeId, text: `✕ ${ignoredWhy(why)}` })),
                )}
              </style>
            ) : null}
            <NetlabCanvas />
          </>
        }
      >
        <LessonStepBar continueAcrossTraces />
        {/* Two services, two cards, in the order they are used. Sharing one
            heading and one box, learners filed "hands out addresses" under
            both names. */}
        <LessonNote
          data-canvas-overlay=""
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            width: 'calc(50% - 18px)',
            maxWidth: 440,
            zIndex: 20,
          }}
        >
          <div data-testid="lesson-brief" style={{ display: 'grid', gap: 8 }}>
            <div
              data-testid="lesson-lead"
              style={{
                fontSize: 16,
                fontWeight: 700,
                lineHeight: 1.6,
                color: 'var(--netlab-text-primary)',
              }}
            >
              {t(
                "First get an address (DHCP). Then find the other side's address from its name (DNS).",
                'まず住所をもらう（DHCP）。次に、名前から相手の住所を調べる（DNS）。',
              )}
            </div>
            {/* Three rows of devices leave the addresses on a phone-sized
                diagram about 6px high, so they are written out here. */}
            {isNarrow ? (
              <div
                data-testid="dhcp-dns-addresses"
                style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 1.6 }}
              >
                {localizedTopology(TOPOLOGY, locale)
                  .nodes.filter((node) => node.data.ip)
                  .map((node) => (
                    <div key={node.id}>
                      {node.data.label}: {node.data.ip}
                    </div>
                  ))}
                {leaseShown && lease?.assignedIp ? (
                  <div style={{ color: 'var(--netlab-accent-green)' }}>
                    {labelOf('dhcp-client')}: {lease.assignedIp}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div data-testid="dhcp-card" style={CARD_STYLE}>
              <div style={ROLE_STYLE}>
                {t('① DHCP = the desk that hands out addresses', '① DHCP＝住所をくれる係')}
              </div>
              <LessonPinned half>
                <button
                  type="button"
                  data-testid="dhcp-run"
                  data-emphasised={hasAddress ? 'no' : 'yes'}
                  onClick={() => void handleRunDhcp()}
                  style={stepButtonStyle(!hasAddress, false)}
                >
                  {t('▶ ① Get an address', '▶ ① 住所をもらう')}
                </button>
              </LessonPinned>
              <div>
                {t(
                  'A machine that has just been plugged in has no address (IP address) yet. It asks the network, and the DHCP server lends it one.',
                  'つないだばかりの機器には、まだ住所（IP アドレス）がありません。ネットワークに尋ねると、DHCP サーバが住所を貸してくれます。',
                )}
              </div>
              <div data-testid="dhcp-predict" style={{ marginTop: 6 }}>
                <div style={{ fontWeight: 700 }}>
                  {t(
                    'First predict: the client has no address yet. Which source IP address can its first message use?',
                    `まず予想：${labelOf('dhcp-client')} にはまだ住所がありません。最初のメッセージの送信元 IP アドレスは何になる？`,
                  )}
                </div>
                <div
                  role="radiogroup"
                  aria-label={t('Source address', '送信元アドレス')}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}
                >
                  {SOURCE_CHOICES.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      role="radio"
                      aria-checked={sourceGuess === choice}
                      data-testid={`dhcp-predict-${choice}`}
                      disabled={discoverSource !== null}
                      onClick={() => setSourceGuess(choice)}
                      style={{
                        ...lessonChoice(sourceGuess === choice),
                        width: 'auto',
                        padding: '6px 10px',
                      }}
                    >
                      {predictionMark(
                        choice,
                        sourceGuess,
                        discoverSource ?? undefined,
                        discoverSource !== null,
                      )}
                      {choice}
                    </button>
                  ))}
                </div>
                {discoverSource !== null ? (
                  <div
                    data-testid="dhcp-predict-result"
                    data-right={
                      sourceGuess === null ? 'none' : String(sourceGuess === discoverSource)
                    }
                    role="status"
                    style={{ marginTop: 4 }}
                  >
                    {sourceGuess !== null ? (
                      <strong>
                        {sourceGuess === discoverSource
                          ? t('Right. ', '正解。')
                          : t('Not quite. ', '不正解。')}
                      </strong>
                    ) : null}
                    {t(
                      `DISCOVER left from ${discoverSource}: the client has no address yet, so it says "no address" and sends to 255.255.255.255, everyone on the LAN.`,
                      `DISCOVER の送信元は ${discoverSource} でした。まだ住所がないので「住所なし」として、LAN の全員（255.255.255.255）へ送ります。`,
                    )}
                  </div>
                ) : null}
              </div>
              <div data-testid="dhcp-extras">
                {t(
                  'It also tells the machine its subnet mask (how far its own network reaches), its default gateway (the way out) and the DNS server to use: options 1, 3 and 6 of the OFFER and the ACK.',
                  'サブネットマスク（どこまでが同じネットワークか）、デフォルトゲートウェイ（外への出口）、使う DNS サーバも一緒に教えてくれます。OFFER と ACK のオプション 1、3、6 です。',
                )}
              </div>
              {clientNow && shownLabel && !inFlight ? (
                <div
                  data-testid="dhcp-client-now"
                  data-state={clientNow.state}
                  style={{ marginTop: 6, fontFamily: 'monospace' }}
                >
                  {t(
                    `On screen: ${shownLabel}. DHCP Client now: `,
                    `表示中：${shownLabel}。いまの ${labelOf('dhcp-client')}：`,
                  )}
                  <strong>{clientNow.state}</strong>
                  {' — '}
                  {clientNow.state === 'BOUND' && clientNow.address
                    ? t(`it may use ${clientNow.address}.`, `${clientNow.address} を使えます。`)
                    : clientNow.state === 'REQUESTING'
                      ? t(
                          'it has asked for the offered address, but may not use it until the ACK arrives.',
                          '申し出られた住所を「ください」と頼みました。ACK が届くまでは使えません。',
                        )
                      : clientNow.state === 'SELECTING'
                        ? t(
                            'no address yet: it is looking for a DHCP server and its offer.',
                            'まだ住所はありません。DHCP サーバと、その申し出を探しています。',
                          )
                        : t('no address.', '住所はありません。')}
                </div>
              ) : null}
              {ignored.length > 0 ? (
                <div data-testid="dhcp-broadcast" style={{ marginTop: 6 }}>
                  {t(
                    `Broadcast: everyone on the LAN hears it. SW-1 sent a copy out of every port, so ${ignored.map(({ nodeId }) => labelOf(nodeId)).join(' and ')} got one too, and ignored it (${ignoredWhy(ignored[0]!.why)}).`,
                    `ブロードキャスト：同じ LAN の全員に届きます。SW-1 がすべてのポートへコピーを送るので、${ignored.map(({ nodeId }) => labelOf(nodeId)).join(' と ')} にも届き、無視されました（${ignoredWhy(ignored[0]!.why)}）。`,
                  )}
                </div>
              ) : null}
              {leaseShown && lease ? (
                <div
                  data-testid="dhcp-result"
                  style={{ marginTop: 6, fontWeight: 700, color: 'var(--netlab-accent-green)' }}
                >
                  {t(
                    `At the end of the four messages the client has the address ${lease.assignedIp}${leaseExtras.length > 0 ? ` (${leaseExtras.join('; ')})` : ''}.`,
                    `4 通のやり取りが終わると、Client は住所 ${lease.assignedIp} をもらっています${leaseExtras.length > 0 ? `（${leaseExtras.join('、')}）` : ''}。`,
                  )}
                  <div data-testid="dhcp-result-where" style={{ fontWeight: 400 }}>
                    {t(
                      'The diagram now shows it under DHCP Client, in green.',
                      `図の ${labelOf('dhcp-client')} の下にも、緑の字で出ました。`,
                    )}
                  </div>
                </div>
              ) : hasAddress ? (
                <div
                  data-testid="dhcp-result-pending"
                  style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}
                >
                  {t(
                    'The address comes with the last message, ACK. Press "Next Step" to follow the four messages; the address shows here and under DHCP Client once the ACK has arrived.',
                    `住所は最後のメッセージ ACK で届きます。「次のステップ」で 4 通を順に見てください。ACK が届くと、ここと図の ${labelOf('dhcp-client')} の下に住所が出ます。`,
                  )}
                </div>
              ) : (
                // The canvas marks the client's link with ⚠ because the client
                // has no address yet ("Missing IP configuration"); the mark
                // goes once DHCP has run. Unexplained, it read as a fault.
                <div
                  data-testid="dhcp-warning-caption"
                  style={{ marginTop: 6, color: 'var(--netlab-accent-yellow)' }}
                >
                  {t(
                    'The ⚠ on the diagram means "DHCP Client has no address yet". Nothing is broken. It goes away when you press ①.',
                    `図の ⚠ は「${labelOf('dhcp-client')} にまだ住所がない」という印です。故障ではありません。① を押すと消えます。`,
                  )}
                </div>
              )}
            </div>
          </div>
        </LessonNote>

        <LessonNote
          data-canvas-overlay=""
          // Beside the first card on a wide screen; on a narrow one, under the
          // diagram, so the diagram is on screen while step ① runs.
          style={
            isNarrow
              ? { bottom: 0 }
              : {
                  position: 'absolute',
                  top: 12,
                  left: 'calc(50% + 6px)',
                  width: 'calc(50% - 18px)',
                  maxWidth: 440,
                  zIndex: 20,
                }
          }
        >
          <div data-testid="dns-card" style={CARD_STYLE}>
            <div style={ROLE_STYLE}>
              {t(
                '② DNS = the phone book that turns a name into an address',
                '② DNS＝名前から住所を調べる電話帳',
              )}
            </div>
            <LessonPinned half order={1}>
              <button
                type="button"
                data-testid="dns-run"
                data-emphasised={hasAddress ? 'yes' : 'no'}
                disabled={!hasAddress}
                onClick={() => void handleResolveAndFetch()}
                style={stepButtonStyle(hasAddress, !hasAddress)}
              >
                {t('▶ ② Fetch the page', '▶ ② ページを取りに行く')}
              </button>
            </LessonPinned>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                marginBottom: 6,
              }}
            >
              {t('Ask for the page by', 'ページの頼み方')}
              <select
                data-testid="fetch-by"
                value={fetchBy}
                onChange={(event) =>
                  setFetchBy(event.target.value === 'address' ? 'address' : 'name')
                }
              >
                <option value="name">{t(`name: ${WEB_NAME}`, `名前：${WEB_NAME}`)}</option>
                <option value="address">
                  {t(`address: ${WEB_ADDRESS}`, `住所：${WEB_ADDRESS}`)}
                </option>
              </select>
            </label>
            {!hasAddress ? (
              <div data-testid="dns-wait-hint" style={{ color: 'var(--netlab-text-secondary)' }}>
                {t(
                  'Press ① first: without an address the client cannot send.',
                  '先に ① を押してください。住所がないと送れません。',
                )}
              </div>
            ) : null}
            <div>
              {t(
                'People use names like web.example.com. A packet needs an address (IP address). DNS answers the question "what is the address of this name?". If DNS stops, a page still opens by its address but not by its name.',
                '人は web.example.com のような名前を使います。でも、パケットを送るには住所（IP アドレス）が要ります。DNS は「この名前の住所は？」に答えます。DNS が止まると、住所を直接入れれば開けますが、名前では開けません。',
              )}
            </div>
            {resolved && !answerShown ? (
              <div
                data-testid="dns-result-pending"
                style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}
              >
                {t(
                  'DNS\'s answer comes back in the second message, DNS RESPONSE. Press "Next Step" to follow it; the answer shows here once it has arrived.',
                  'DNS の答えは 2 通目の DNS RESPONSE で返ってきます。「次のステップ」で追ってください。届くと、ここに答えが出ます。',
                )}
              </div>
            ) : null}
            {resolved && answerShown ? (
              <div
                data-testid="dns-result"
                style={{ marginTop: 6, fontWeight: 700, color: 'var(--netlab-accent-green)' }}
              >
                {story.lookedUp
                  ? t(
                      `DNS answered: the address of ${resolved.name} is ${resolved.address}.`,
                      `DNS が「${resolved.name} の住所は ${resolved.address}」と答えました。`,
                    )
                  : fetchedBy === 'address'
                    ? t(
                        `The page was asked for by its address, ${resolved.address}: there was no name to look up.`,
                        `ページを住所 ${resolved.address} で頼んだので、調べる名前がありませんでした。`,
                      )
                    : t(
                        `The client still remembers that ${resolved.name} is ${resolved.address}, so this time it did not ask DNS.`,
                        `${resolved.name} の住所 ${resolved.address} は、さっき調べて覚えています。だから今回は DNS に聞きませんでした。`,
                      )}
              </div>
            ) : null}
            {/* What the press ran, in the order it ran: the name, the
                connection, the page. The handshake is the TCP lesson's, so it
                is one line here that opens. */}
            {resolved && story.asked ? (
              <ol
                data-testid="fetch-story"
                style={{ margin: '6px 0 0', paddingLeft: 20, display: 'grid', gap: 4 }}
              >
                <li data-testid="fetch-story-lookup">
                  {story.lookedUp
                    ? t(
                        'Look up the name (DNS): the question (DNS QUERY) and its answer (DNS RESPONSE).',
                        '名前を調べる（DNS）：質問（DNS QUERY）と、その答え（DNS RESPONSE）。',
                      )
                    : fetchedBy === 'address'
                      ? t(
                          'Look up the name (DNS): not needed. No name was used.',
                          '名前を調べる（DNS）：不要です。名前を使っていません。',
                        )
                      : t(
                          'Look up the name (DNS): not needed this time. The answer is remembered.',
                          '名前を調べる（DNS）：今回は不要です。答えを覚えています。',
                        )}
                </li>
                <li>
                  <details data-testid="fetch-handshake">
                    <summary data-testid="fetch-handshake-summary" style={{ cursor: 'pointer' }}>
                      {t(
                        `Open a TCP connection (${story.handshake.length} messages)`,
                        `TCP の接続（${story.handshake.length} 回のやり取り）`,
                      )}
                    </summary>
                    <div
                      data-testid="fetch-handshake-detail"
                      style={{ color: 'var(--netlab-text-secondary)' }}
                    >
                      {t(
                        'SYN = "Hello?" (Client → Web Server) → SYN-ACK = "Yes, I hear you" (Web Server → Client) → ACK = "Right, let us talk" (Client → Web Server). The same three messages as in the TCP lesson. Only after them does the client ask for the page.',
                        'SYN＝「もしもし」（Client → Web Server） → SYN-ACK＝「はい、聞こえます」（Web Server → Client） → ACK＝「では話します」（Client → Web Server）。TCP のレッスンと同じ 3 回です。ページを頼むのは、このあとです。',
                      )}
                    </div>
                  </details>
                </li>
                <li data-testid="fetch-story-page">
                  {story.answered
                    ? t(
                        'Fetch the page (HTTP): GET = "please send me this page" → 200 = "here it is", with the page inside.',
                        'ページを取りに行く（HTTP）：GET＝「このページをください」 → 200＝「どうぞ」。この返事にページが入っています。',
                      )
                    : t(
                        'Ask for the page (HTTP): GET = "please send me this page".',
                        'ページを頼む（HTTP）：GET＝「このページをください」。',
                      )}
                </li>
              </ol>
            ) : null}
            {resolved && story.asked ? (
              <div data-testid="fetch-story-steps" style={{ marginTop: 4 }}>
                {t(
                  `"Next step" walks these ${state.traces.length} messages one at a time.`,
                  `「次のステップ」で、この ${state.traces.length} 通を 1 通ずつ見られます。`,
                )}
              </div>
            ) : null}
            <div
              data-testid="dhcp-details-hint"
              style={{ marginTop: 6, fontSize: 12, color: 'var(--netlab-text-muted)' }}
            >
              {t(
                'Pressing a device on the diagram shows its settings at the end of the whole exchange, not at the step on screen. The "DHCP Client now" line follows the step.',
                `図の機器を押すと、やり取りがすべて終わったあとの設定が見られます。いま表示中のステップの設定ではありません。ステップに合わせて変わるのは「いまの ${labelOf('dhcp-client')}」の行です。`,
              )}
            </div>
          </div>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel
        defaultWidth={360}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        {/* From the start: the goals and hints; reached only by a finished press of ②. */}
        <LessonChallenges
          lessonId="dhcp-dns"
          challenges={dhcpDnsChallenges(
            dhcpDnsObservation(state, engine.getDnsCache('dhcp-client')),
          )}
        />
        {shownLabel?.startsWith('DHCP') ? <DhcpFieldsCard message={shownMessage} /> : null}
        <StepControls continueAcrossTraces />
      </LessonPanel>
    </LessonSplit>
  );
}

export default function DhcpDnsDemo() {
  return (
    <DemoShell
      title="DHCP & DNS"
      desc="Get an address with DHCP, then turn a name into an address with DNS, one message at a time."
    >
      <DhcpDnsDemoNetwork />
    </DemoShell>
  );
}

/** Inside the shell, where the learner's language is known (REQ-619e). */
function DhcpDnsDemoNetwork() {
  const locale = useGalleryLocale();
  const phone = usePhoneTopology(useMemo(() => localizedTopology(TOPOLOGY, locale), [locale]));
  return (
    <NetlabProvider key={`${phone.layout}-${locale}`} topology={phone.topology}>
      <SimulationProvider>
        <DhcpDnsDemoInner />
      </SimulationProvider>
    </NetlabProvider>
  );
}

/** The DHCP message on screen, field by field (REQ-619b). */
function DhcpFieldsCard({ message }: { message: DhcpMessage | null }) {
  const t = useT();
  return (
    <div data-testid="dhcp-fields" style={{ ...LESSON_CARD, margin: 12, fontSize: 12 }}>
      <div style={LESSON_LABEL}>{t('DHCP fields', 'DHCP のフィールド')}</div>
      {message === null ? (
        <div style={{ color: 'var(--netlab-text-secondary)', lineHeight: 1.6 }}>
          {t(
            'Press "Next step" to open the fields of the message on screen.',
            '「次のステップ」を押すと、表示中のメッセージのフィールドが開きます。',
          )}
        </div>
      ) : (
        <>
          <div style={{ fontWeight: 700, margin: '4px 0 6px', lineHeight: 1.6 }}>
            {`DHCP ${message.messageType} = `}
            {t(MEANING[message.messageType].en, MEANING[message.messageType].ja)}
          </div>
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto minmax(0, 1fr)',
              columnGap: 10,
              rowGap: 2,
              margin: 0,
              fontFamily: 'monospace',
            }}
          >
            {dhcpFields(message).map((field) => (
              <div
                key={field.id}
                data-testid={`dhcp-field-${field.id}`}
                data-marked={field.marked ? 'true' : undefined}
                style={{
                  display: 'contents',
                  color: field.marked ? 'var(--netlab-accent-green)' : 'var(--netlab-text-primary)',
                  fontWeight: field.marked ? 700 : 400,
                }}
              >
                <dt style={{ color: field.marked ? 'inherit' : 'var(--netlab-text-secondary)' }}>
                  {t(field.label.en, field.label.ja)}
                </dt>
                <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
                  <span style={{ whiteSpace: 'nowrap' }}>{field.value}</span>
                  {field.marked ? (
                    <div>{t('← the offered address', '← 申し出られた住所')}</div>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          {message.messageType === 'ACK' ? (
            // The TCP lesson has just taught "ACK" as its third message.
            <div
              data-testid="dhcp-ack-note"
              style={{ marginTop: 6, color: 'var(--netlab-text-secondary)', lineHeight: 1.6 }}
            >
              {t(
                'This ACK is DHCP\'s own message, not the ACK of TCP. Both are a reply that means "understood".',
                'DHCP の ACK は、TCP の ACK とは別のものです。どちらも「了解」という意味の返事です。',
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
