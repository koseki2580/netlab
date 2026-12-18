import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useGalleryLocale, useT } from '../localeContext';
import DemoShell from '../DemoShell';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import {
  LessonCanvas,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  LessonStepBar,
  usePhoneTopology,
} from '../components/LessonPanel';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { SimulationControls } from '../../src/components/simulation/SimulationControls';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { en } from '../../src/i18n/locales/en';
import { ja } from '../../src/i18n/locales/ja';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { useViewport } from '../../src/utils/useViewport';
import type { PacketHop, PacketTrace, SimulationState } from '../../src/types/simulation';
import { NAT_DEMO_TOPOLOGY } from './natDemoTopology';
import { readDemoEmbedParams } from '../embedParams';
import { isNeighborLookupHop } from '../../src/types/simulation';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  NAT_HOME_NODE,
  NAT_INBOUND_PORTS,
  NAT_INBOUND_SENDER_PORTS,
  natChallenges,
  natConnectionsSeen,
  natInboundOutcome,
  natLessonActions,
  natObservation,
  type NatInboundPort,
  type NatInboundSenderPort,
} from '../networking/natChallenges';
import { useSettled } from '../networking/settledState';

export { NAT_DEMO_TOPOLOGY };

/**
 * The address rewrite is said on the diagram, but only as "sender A → B":
 * what happened, not what it is for. A learner who had watched it answered
 * "NAT makes it faster". This lesson's bubbles lead with the purpose.
 */
const BUBBLE_WORDS = {
  en: {
    'simulation.packetStory.natSource':
      'Everyone at home shares one address: sender {{from}} → {{to}}',
    'simulation.packetStory.natDestination':
      'Passed on to the machine inside: destination {{from}} → {{to}}',
  },
  ja: {
    'simulation.packetStory.natSource': '家のみんなで 1 つの住所を共有：送り主 {{from}} → {{to}}',
    'simulation.packetStory.natDestination': '中の機器へ渡すために書き換え：宛先 {{from}} → {{to}}',
  },
} as const;

function NatBubbleWords({ children }: { children: ReactNode }) {
  const locale = useGalleryLocale();
  const catalog = useMemo(
    () => (locale === 'ja' ? { ...ja, ...BUBBLE_WORDS.ja } : { ...en, ...BUBBLE_WORDS.en }),
    [locale],
  );
  return (
    <I18nProvider locale={locale} catalog={catalog}>
      {children}
    </I18nProvider>
  );
}

function ActionButton({
  label,
  onClick,
  testId,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  testId: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={disabled}
      // Filled, like every other lesson's send button: as an outline these
      // did not look like something to press.
      style={{
        background: '#115e59',
        border: '1px solid #0f766e',
        borderRadius: 8,
        color: '#ecfeff',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        fontSize: 14,
        fontWeight: 700,
        padding: '10px 12px',
        textAlign: 'left',
      }}
    >
      {label}
    </button>
  );
}

// An address and its port are one thing to read: 「203.0.113.1:1 / 024」 broke
// in the middle of the number on a phone.
/** The Internet Host's address, the sender of every send from outside. */
const INTERNET_HOST = '198.51.100.10';

const ADDRESS: CSSProperties = { whiteSpace: 'nowrap', fontFamily: 'monospace' };
/** An address that may break only where a `<wbr>` allows, after its colon. */
const WRAPPING_ADDRESS: CSSProperties = { ...ADDRESS, whiteSpace: 'normal' };

/**
 * The router's translation table, in the words the lesson's text uses
 * (private / global), with the formal names in brackets. On a narrow screen
 * each translation is a short list instead of a row, so no address is cut.
 */
function NatSharingTable({ state }: { state: SimulationState }) {
  const t = useT();
  const { isNarrow } = useViewport();
  const entries = state.natTables.flatMap((table) => table.entries);
  const fresh = useRowsAddedByLastSend(
    state.traces[state.traces.length - 1]?.packetId,
    entries.map((entry) => entry.id),
  );
  // On a phone the table scrolls with the panel: the row a send adds is
  // brought into view, so the second send's row is not left under the fold.
  const firstFresh = entries.find((entry) => fresh.has(entry.id))?.id;
  const firstFreshRow = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (isNarrow && firstFresh) firstFreshRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [isNarrow, firstFresh]);
  // The rows the last send added: tinted, edged, and tagged in words (REQ-601).
  const rowMark = (id: string): CSSProperties =>
    fresh.has(id)
      ? {
          background: 'color-mix(in srgb, var(--netlab-accent-green) 14%, transparent)',
          boxShadow: 'inset 3px 0 0 var(--netlab-accent-green)',
          borderRadius: 4,
        }
      : {};
  // In the wide grid the mark is drawn on each cell of the row, edged on the first.
  const cellMark = (id: string, place: 'first' | 'middle' | 'last'): CSSProperties =>
    fresh.has(id)
      ? {
          background: 'color-mix(in srgb, var(--netlab-accent-green) 14%, transparent)',
          padding: '2px 12px 2px 0',
          ...(place === 'first'
            ? { boxShadow: 'inset 3px 0 0 var(--netlab-accent-green)', paddingLeft: 6 }
            : {}),
        }
      : { padding: '2px 12px 2px 0', ...(place === 'first' ? { paddingLeft: 6 } : {}) };
  const newTag = (id: string) =>
    fresh.has(id) ? (
      <span
        data-testid="nat-row-new"
        style={{
          marginLeft: 6,
          padding: '0 6px',
          borderRadius: 999,
          border: '1px solid var(--netlab-accent-green)',
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }}
      >
        {t('New', '追加')}
      </span>
    ) : null;

  const columns = [
    {
      head: t('Private (inside local)', 'プライベート（内部ローカル）'),
      hint: t('address inside the home', '家の中での住所'),
    },
    {
      head: t('Global (inside global)', 'グローバル（内部グローバル）'),
      hint: t('address seen from outside', '外から見える住所'),
    },
    { head: t('Other side', '相手'), hint: t('who it talks to', '通信の相手') },
    { head: t('Direction', '向き'), hint: '' },
  ];
  const direction = (type: string) =>
    type === 'snat' ? t('out (SNAT)', '中→外（SNAT）') : t('in (DNAT)', '外→中（DNAT）');
  const grid: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, auto)) auto',
    // No column gap: each cell pads its own right side, so a marked row is one band.
    gap: '4px 0',
    alignItems: 'start',
  };

  return (
    <div
      data-testid="nat-table"
      style={{
        background: 'var(--netlab-bg-panel)',
        border: '1px solid var(--netlab-border-subtle)',
        borderRadius: 8,
        padding: 12,
        color: 'var(--netlab-text-primary)',
        fontSize: 12,
        lineHeight: 1.6,
      }}
    >
      <div
        data-testid="nat-table-heading"
        style={{ fontWeight: 700, color: 'var(--netlab-text-secondary)', marginBottom: 6 }}
      >
        {t(
          'Translation table (what the router R-Edge remembers)',
          '変換表（ルータ R-Edge が覚えている対応）',
        )}
      </div>
      {entries.length === 0 ? (
        <div data-testid="nat-table-empty" style={{ color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Nothing yet. Press a button above and a line appears here.',
            'まだ空です。上のボタンを押すと、ここに 1 行増えます。',
          )}
        </div>
      ) : isNarrow ? (
        <div data-testid="nat-table-grid" style={{ display: 'grid', gap: 8 }}>
          {entries.map((entry) => (
            <div
              key={entry.id}
              ref={entry.id === firstFresh ? firstFreshRow : undefined}
              data-testid="nat-table-row"
              data-new={fresh.has(entry.id) ? 'true' : 'false'}
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr',
                gap: '2px 10px',
                padding: '8px 0 4px 8px',
                borderTop: '1px solid var(--netlab-border-subtle)',
                ...rowMark(entry.id),
              }}
            >
              <span style={{ color: 'var(--netlab-text-secondary)' }}>{columns[0]!.head}</span>
              <span data-testid="nat-inside-local" style={ADDRESS}>
                {`${entry.insideLocalIp}:${entry.insideLocalPort}`}
              </span>
              <span style={{ color: 'var(--netlab-text-secondary)' }}>{columns[1]!.head}</span>
              <span data-testid="nat-inside-global" style={{ ...ADDRESS, fontWeight: 700 }}>
                {`${entry.insideGlobalIp}:${entry.insideGlobalPort}`}
              </span>
              <span style={{ color: 'var(--netlab-text-secondary)' }}>{columns[2]!.head}</span>
              <span data-testid="nat-outside-peer" style={ADDRESS}>
                {`${entry.outsidePeerIp}:${entry.outsidePeerPort}`}
              </span>
              <span style={{ color: 'var(--netlab-text-secondary)' }}>{columns[3]!.head}</span>
              <span>
                {direction(entry.type)}
                {newTag(entry.id)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div data-testid="nat-table-grid" style={grid}>
          {columns.map((column) => (
            <span
              key={column.head}
              style={{ color: 'var(--netlab-text-secondary)', paddingRight: 12 }}
            >
              <strong>{column.head}</strong>
              {column.hint ? <div style={{ fontSize: 11 }}>{column.hint}</div> : null}
            </span>
          ))}
          {entries.map((entry) => (
            // One row of the grid: its cells stay the grid's own, so the
            // columns are sized by every row; each cell carries the mark. An
            // address may break after its colon, never inside a number: beside
            // the diagram three of them did not fit and ran into each other.
            <div
              key={entry.id}
              data-testid="nat-table-row"
              data-new={fresh.has(entry.id) ? 'true' : 'false'}
              style={{ display: 'contents' }}
            >
              <span
                data-testid="nat-inside-local"
                style={{ ...WRAPPING_ADDRESS, ...cellMark(entry.id, 'first') }}
              >
                {entry.insideLocalIp}:
                <wbr />
                {entry.insideLocalPort}
              </span>
              <span
                data-testid="nat-inside-global"
                style={{ ...WRAPPING_ADDRESS, fontWeight: 700, ...cellMark(entry.id, 'middle') }}
              >
                {entry.insideGlobalIp}:
                <wbr />
                {entry.insideGlobalPort}
              </span>
              <span
                data-testid="nat-outside-peer"
                style={{ ...WRAPPING_ADDRESS, ...cellMark(entry.id, 'middle') }}
              >
                {entry.outsidePeerIp}:
                <wbr />
                {entry.outsidePeerPort}
              </span>
              <span style={{ whiteSpace: 'nowrap', ...cellMark(entry.id, 'last') }}>
                {direction(entry.type)}
                {newTag(entry.id)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The ids of the rows that appeared since the send before the last one: the
 * rows the last send added. A send that adds none (a reply) marks none.
 */
function useRowsAddedByLastSend(lastSend: string | undefined, ids: readonly string[]) {
  const key = ids.join(' ');
  // What the table held while each of the last two sends was the latest.
  const [seen, setSeen] = useState({ send: lastSend, before: '', now: key });
  if (seen.send !== lastSend) setSeen({ send: lastSend, before: seen.now, now: key });
  else if (seen.now !== key) setSeen({ ...seen, now: key });
  if (lastSend === undefined) return new Set<string>();
  const before = new Set(seen.send === lastSend ? seen.before.split(' ') : seen.now.split(' '));
  return new Set(ids.filter((id) => !before.has(id)));
}

/** What the table now shows, said in one line with the purpose first. */
function NatResult({ state }: { state: SimulationState }) {
  const t = useT();
  // The lesson's status is the last send's (REQ-480): after a reply or a send
  // from outside this line was left standing, saying what an older send did.
  const last = state.traces[state.traces.length - 1];
  const outbound = state.natTables
    .flatMap((table) => table.entries)
    .filter((entry) => entry.type === 'snat');
  const first = outbound[0];
  if (!first || !last?.packetId.startsWith('nat-snat')) return null;
  const machines = new Set(outbound.map((entry) => entry.insideLocalIp)).size;
  const ports = outbound.map((entry) => entry.insideGlobalPort).join(t(' and ', ' と '));

  return (
    <div
      data-testid="nat-result"
      data-machines={machines}
      style={{
        fontSize: 14,
        fontWeight: 700,
        lineHeight: 1.6,
        color: 'var(--netlab-accent-green)',
      }}
    >
      {machines > 1
        ? t(
            `${machines} machines at home are sharing one address, ${first.insideGlobalIp}. The server outside sees both as coming from ${first.insideGlobalIp}; the router tells them apart by port number (${ports}).`,
            `家の ${machines} 台が、1 つの住所 ${first.insideGlobalIp} を共有しています。外のサーバには、どちらも ${first.insideGlobalIp} から来たように見えます。ルータはポート番号（${ports}）で見分けます。`,
          )
        : t(
            `Everyone at home shares one address: from outside, ${first.insideLocalIp} is seen as ${first.insideGlobalIp}. Send from the other client too: it gets the same address.`,
            `家のみんなで 1 つの住所を共有します。${first.insideLocalIp} は、外からは ${first.insideGlobalIp} に見えます。もう 1 台からも送ると、同じ住所になります。`,
          )}
    </div>
  );
}

/**
 * The rows of a send the lesson is about. The router's address lookup (ARP)
 * is the ARP lesson's subject; on the first send here it buried the two rows
 * that rewrite an address. Later sends ask nothing: the answers are remembered.
 */
export function isNatLessonRow(item: PacketHop | PacketTrace): boolean {
  return !('event' in item) || !isNeighborLookupHop(item);
}

/** The way back, said in words once a reply has been sent. */
function NatReplyResult({ state }: { state: SimulationState }) {
  const t = useT();
  const trace = state.traces[state.traces.length - 1];
  if (!trace?.packetId.startsWith('nat-reply') || trace.status !== 'delivered') return null;
  const back = trace.hops.find((hop) => hop.natTranslation)?.natTranslation;
  if (!back) return null;
  const home = NAT_HOME_NODE[back.postDstIp]?.label ?? back.postDstIp;

  return (
    <div
      data-testid="nat-reply-result"
      style={{
        fontSize: 14,
        fontWeight: 700,
        lineHeight: 1.6,
        color: 'var(--netlab-accent-green)',
      }}
    >
      {t(
        `The reply came back addressed to ${back.preDstIp}:${back.preDstPort}. The router looked in its table, put the destination back to ${back.postDstIp}:${back.postDstPort}, and handed it to ${home}.`,
        `返事は ${back.preDstIp}:${back.preDstPort} あてに戻ってきました。ルータは変換表を見て、宛先を ${back.postDstIp}:${back.postDstPort} に戻し、${home} に渡しました。`,
      )}
    </div>
  );
}

/**
 * What became of a send from outside, in words (REQ-480). The trace only said
 * "no-nat-entry", far down the page, and never showed the sender's port — the
 * very thing that decides whether a row lets it in.
 */
function NatInboundResult({ state }: { state: SimulationState }) {
  const t = useT();
  const outcome = natInboundOutcome(state);
  if (!outcome) return null;
  const dropped = outcome.result === 'dropped';

  return (
    <div
      data-testid="nat-inbound-result"
      data-result={outcome.result}
      role="status"
      style={{
        fontSize: 14,
        fontWeight: 700,
        lineHeight: 1.6,
        color: dropped ? 'var(--netlab-accent-red)' : 'var(--netlab-accent-green)',
      }}
    >
      {dropped ? '✕ ' : '✓ '}
      {t(outcome.text.en, outcome.text.ja)}
    </div>
  );
}

function NatDemoInner() {
  const t = useT();
  const { isNarrow } = useViewport();
  const { sendPacket, state: latest } = useSimulation();
  const inFlight = useJourneyInFlight();
  // The table, the result and the connections to answer wait for the packet (REQ-647).
  const state = useSettled(latest, inFlight);
  const { topology } = useNetlabContext();
  // The same sends the challenge tests make. A reply answers one connection
  // the server saw, to the address and port it saw (natConnectionsSeen); the
  // learner picks which, by port, as the server knows nothing else.
  const actions = natLessonActions(sendPacket);
  const connections = natConnectionsSeen(state);
  const [inboundPort, setInboundPort] = useState<NatInboundPort>(NAT_INBOUND_PORTS[0]);
  const [senderPort, setSenderPort] = useState<NatInboundSenderPort>(NAT_INBOUND_SENDER_PORTS[0]);
  const outside = topology.nodes
    .find((node) => node.id === 'nat-router')
    ?.data.interfaces?.find((iface) => iface.nat === 'outside')?.ipAddress;
  const forwarding =
    topology.nodes.find((node) => node.id === 'nat-router')?.data.portForwardingRules ?? [];

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
      <LessonStepBar step={false} />

      <LessonPanel
        defaultWidth={500}
        maxWidth={760}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 12,
          }}
        >
          {/* On a phone the buttons are pinned above this panel: the table is
              the first thing under them (REQ-601). */}
          {isNarrow ? <NatSharingTable state={state} /> : null}
          <div
            data-testid="lesson-brief"
            style={{
              background: 'var(--netlab-bg-panel)',
              border: '1px solid var(--netlab-border-subtle)',
              borderRadius: 8,
              padding: '10px 12px',
              fontSize: 13,
              lineHeight: 1.7,
              color: 'var(--netlab-text-primary)',
            }}
          >
            <div style={{ color: 'var(--netlab-text-secondary)', fontWeight: 700 }}>
              {t('How NAT works', 'NAT のしくみ')}
            </div>
            <div
              data-testid="lesson-lead"
              style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.6, margin: '2px 0 6px' }}
            >
              {t(
                'NAT lets everyone at home share one address.',
                'NAT は、家のみんなで 1 つの住所を共有するしくみです。',
              )}
            </div>
            <div>
              {t(
                'Machines at home use addresses that only work inside (private addresses, such as 192.168.1.10). On the way out, the router at the exit rewrites the sender to its own address (the global address, 203.0.113.1). When the reply comes back, it puts the private address back. After a send, the Internet Host can reply to the address and port it saw.',
                '家の中の機器は、中だけで通じる住所（プライベートアドレス。例：192.168.1.10）を使います。外へ出るとき、出口のルータが送り主を自分の住所（グローバルアドレス 203.0.113.1）に書き換えます。返事が戻ったら、元の住所に戻します。送ったあとは、Internet Host から、自分に見えた住所とポートへ返事を送れます。',
              )}
            </div>
            <div style={{ marginTop: 6 }}>
              {t(
                'Send from Client A, then from Client B, with the buttons below (each sends at once). Both get the same address and are told apart by port number.',
                '下のボタンで、Client A と Client B から送ってみましょう（押すとすぐ送られます）。2 台とも同じ住所になり、ポート番号で区別されます。',
              )}
            </div>
            {/* The course called a switch's socket a port; this is the other sense. */}
            <div data-testid="nat-port-gloss" style={{ marginTop: 6 }}>
              {t(
                'A port here is not a socket for a cable: it is the number of a window inside a machine.',
                'ここでいうポートは、ケーブルの差し込み口ではなく、機器の中の窓口の番号です。',
              )}
            </div>
            <div
              data-testid="nat-port-allocation-note"
              style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}
            >
              {t(
                'This NAT allocates public ports in order starting at 1024.',
                'この画面の NAT は、外側のポート番号を 1024 から順に割り当てます。',
              )}
              <details data-testid="lesson-more" style={{ marginTop: 4 }}>
                <summary style={{ cursor: 'pointer' }}>
                  {t('More detail (on real devices)', 'もっと詳しく（実際の機器では）')}
                </summary>
                <div style={{ marginTop: 4 }}>
                  {t(
                    "Many real NATs, such as Linux MASQUERADE or Cisco PAT, keep the client's own port when it is free. It starts at 1024 because ports 0 to 1023 are the well-known range reserved for standard services; where real NATs start differs: Linux picks from 1024 to 65535 by default when it cannot keep the client's port, and many devices use a higher configured range.",
                    '実際の NAT の多く（Linux の MASQUERADE や Cisco の PAT など）は、空いていればクライアントのポート番号をそのまま使います。1024 から始めるのは、0〜1023 が標準的なサービス用に予約されたウェルノウンポートだからです。実際の NAT がどこから割り当て始めるかは実装によって異なり、Linux はクライアントのポート番号をそのまま使えないとき既定で 1024〜65535 から選び、多くの機器はもっと大きい番号の範囲を設定して使います。',
                  )}
                </div>
              </details>
            </div>
          </div>
          <LessonPinned>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <ActionButton
                testId="nat-send-client-a"
                label={t('▶ Send out from Client A', '▶ Client A から外へ送る')}
                onClick={() => void actions.sendFromA()}
              />
              <ActionButton
                testId="nat-send-client-b"
                label={t('▶ Send out from Client B', '▶ Client B から外へ送る')}
                onClick={() => void actions.sendFromB()}
              />
              {connections.length === 0 ? (
                <ActionButton
                  testId="nat-send-reply"
                  disabled
                  label={t('▶ Send the reply from Internet Host', '▶ Internet Host から返事を送る')}
                  onClick={() => undefined}
                />
              ) : (
                // One reply per connection the server saw, named only by what
                // it saw: which machine it reaches is the router's to decide.
                <div style={{ display: 'grid', gap: 8 }}>
                  {connections.map((connection) => {
                    const to = `${connection.seen.ip}:${connection.seen.port}`;
                    return (
                      <ActionButton
                        key={to}
                        testId={`nat-send-reply-${connection.seen.port}`}
                        label={t(
                          `▶ Reply from Internet Host to ${to}`,
                          `▶ Internet Host から ${to} へ返事を送る`,
                        )}
                        onClick={() => void actions.sendReply(connection)}
                      />
                    );
                  })}
                </div>
              )}
              <ActionButton
                testId="nat-send-inbound"
                label={t(
                  `▶ Send in from ${INTERNET_HOST}:${senderPort} to ${outside}:${inboundPort}`,
                  `▶ 外の ${INTERNET_HOST}:${senderPort} から ${outside}:${inboundPort} へ送る`,
                )}
                onClick={() => void actions.sendInbound(inboundPort, senderPort)}
              />
            </div>
          </LessonPinned>
          {/* Right under the buttons that fill it (REQ-601). */}
          {isNarrow ? null : <NatSharingTable state={state} />}
          {/* The router's setting, as it is configured: which port it opens,
              and to where. What that does is for the learner to find out. */}
          <div
            data-testid="nat-inbound-note"
            style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--netlab-text-secondary)' }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {t('Port to send in to from outside:', '外から送るときの宛先ポート：')}
              <select
                data-testid="nat-inbound-port"
                value={inboundPort}
                onChange={(event) => setInboundPort(Number(event.target.value) as NatInboundPort)}
                style={{ minHeight: 32, fontSize: 13 }}
              >
                {NAT_INBOUND_PORTS.map((port) => (
                  <option key={port} value={port}>
                    {port}
                  </option>
                ))}
              </select>
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                marginTop: 4,
              }}
            >
              {t(
                `Sender port at the Internet Host (${INTERNET_HOST}):`,
                `Internet Host（${INTERNET_HOST}）の送り主ポート：`,
              )}
              <select
                data-testid="nat-inbound-sender-port"
                value={senderPort}
                onChange={(event) =>
                  setSenderPort(Number(event.target.value) as NatInboundSenderPort)
                }
                style={{ minHeight: 32, fontSize: 13 }}
              >
                {NAT_INBOUND_SENDER_PORTS.map((port) => (
                  <option key={port} value={port}>
                    {port === 80
                      ? t('80 (its web service’s port)', '80（Web サービスのポート）')
                      : t(`${port} (a new connection)`, `${port}（新しい接続）`)}
                  </option>
                ))}
              </select>
            </label>
            <div data-testid="nat-forwarding-rules" style={{ marginTop: 4 }}>
              {t('R-Edge’s port-forwarding settings:', 'R-Edge のポートフォワード設定：')}{' '}
              {forwarding.map((rule) => (
                <span key={`${rule.proto}-${rule.externalPort}`} style={ADDRESS}>
                  {`${rule.proto.toUpperCase()} ${rule.externalPort} → ${rule.internalIp}:${rule.internalPort}`}
                </span>
              ))}
            </div>
          </div>

          <NatResult state={state} />
          <NatReplyResult state={state} />
          <NatInboundResult state={state} />
          {/* Shown from the start: the goals are there to plan the sends by. */}
          <LessonChallenges
            lessonId="nat"
            challenges={natChallenges(natObservation(latest, topology))}
            pending={inFlight}
          />

          <div
            style={{
              flex: 1,
              minHeight: 0,
              background: 'var(--netlab-bg-panel)',
              border: '1px solid var(--netlab-border-subtle)',
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            <PacketTimeline holdUnreached filter={isNatLessonRow} />
          </div>
          <div
            data-testid="nat-arp-note"
            style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--netlab-text-secondary)' }}
          >
            {t(
              'This list leaves out the ARP rows, so its numbers can skip. Each device remembers an ARP answer, as a real one does, so only the first send to an address asks for it.',
              'この一覧では ARP の行を省いています。だから番号が飛ぶことがあります。どの機器も本物と同じように ARP の答えを覚えているので、ある宛先へ聞くのは最初に送るときだけです。',
            )}
          </div>

          <div style={{ flex: 2, minHeight: 0 }}>
            <HopInspector holdUnreached />
          </div>
        </div>

        <div
          data-testid="nat-controls-note"
          style={{
            padding: '6px 12px',
            fontSize: 11,
            lineHeight: 1.5,
            color: 'var(--netlab-text-secondary)',
            borderTop: '1px solid var(--netlab-bg-surface)',
          }}
        >
          {t(
            'The controls below replay the last send one step at a time (▶ play, → one step). ⟳ reset also empties the NAT table, so use it only to start over.',
            '下の操作で、最後に送ったパケットを 1 ステップずつ見直せます（▶ 再生、→ 1 ステップ）。⟳ リセットは NAT の変換表も空にするので、最初からやり直すときだけ使います。',
          )}
        </div>
        {/* No generic send here: it resets the engine, which empties the NAT
            table, so the sharing the lesson's own buttons built up vanished. */}
        <SimulationControls showSend={false} />
      </LessonPanel>
    </LessonSplit>
  );
}

export default function NatDemo() {
  const params = new URLSearchParams(window.location.search);
  const sandboxIntroId = params.get('intro') ?? null;
  const tutorialId = sandboxIntroId ? null : (params.get('tutorial') ?? null);
  const sandboxEnabled = params.get('sandbox') === '1';
  const { embedded, embedMode, parentOrigin } = readDemoEmbedParams();
  const tutorialProps = tutorialId ? { tutorialId } : {};

  const phone = usePhoneTopology(NAT_DEMO_TOPOLOGY);
  return (
    <DemoShell
      title="NAT / PAT"
      desc="Two machines at home share one outside address: watch the router rewrite the sender and keep a table."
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
        <NatBubbleWords>
          <SimulationProvider>
            <NatDemoInner />
          </SimulationProvider>
        </NatBubbleWords>
      </NetlabProvider>
    </DemoShell>
  );
}
