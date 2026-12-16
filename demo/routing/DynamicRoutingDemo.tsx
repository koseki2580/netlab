import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabContext, useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetlabNode, NetworkTopology } from '../../src/types/topology';
import { useViewport } from '../../src/utils/useViewport';
import DemoShell from '../DemoShell';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  LessonCanvas,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  usePhoneTopology,
  type PhonePositions,
} from '../components/LessonPanel';
import { LESSON_CARD, LESSON_TEAL_BUTTON, lessonChoice } from '../components/lessonStyles';
import { useGalleryLocale, useT } from '../localeContext';
import {
  QuestionCard,
  R1CostSelect,
  startOf,
  useBgpSteps,
  type QuestionProgress,
} from './DynamicRoutingQuestion';
import { LOCAL_PREF_RANGE, dynamicRoutingChallenges } from './dynamicRoutingChallenges';
import { questionsOf, routerNotes, type QuestionId } from './dynamicRoutingLesson';
import {
  START_R3_LOCAL_PREF,
  buildDynamicRoutingTopology,
  type DynamicProtocol,
  type LessonSetup,
} from './dynamicRoutingNetwork';
import { LinkCostsPanel } from './OspfLinkCosts';
import { routeNextHops } from './routeDisplay';

interface ProtocolMeta {
  label: string;
  accent: string;
  summary: string;
  summaryJa: string;
}

const PROTOCOL_META: Record<DynamicProtocol, ProtocolMeta> = {
  rip: {
    label: 'RIP',
    accent: 'var(--netlab-accent-green)',
    summary:
      'Hop count only: the fewest routers to cross wins. When two ways have the same number, RIP cannot tell them apart and installs both.',
    summaryJa:
      'ホップ数だけで決めます。通るルータの数が少ないほうが選ばれます。同じ数の道が 2 つあると、RIP には区別がつかず、両方を経路表に入れます。',
  },
  ospf: {
    label: 'OSPF',
    accent: 'var(--netlab-accent-cyan)',
    summary:
      'OSPF adds up the cost of each link a packet leaves by (SPF). The lowest total wins; equal totals are both kept.',
    summaryJa:
      'OSPF は、パケットが出ていくリンクのコストを足し合わせます（SPF）。合計が最も小さい道が選ばれ、合計が同じなら両方が残ります。',
  },
  bgp: {
    label: 'BGP',
    accent: 'var(--netlab-accent-orange)',
    summary:
      'LOCAL_PREF is compared before AS_PATH: the higher LOCAL_PREF wins, whatever the path length.',
    summaryJa:
      'BGP は AS_PATH より先に LOCAL_PREF を比べます。AS_PATH の長さにかかわらず、LOCAL_PREF の高いほうが選ばれます。',
  },
};

/** The BGP topology for a LOCAL_PREF on R1's session to R3, for the challenges. */
const bgpTopologyFor = (r3LocalPref: number) =>
  buildDynamicRoutingTopology({ protocol: 'bgp', r3LocalPref });

/** The LOCAL_PREF R1 gives routes from R3 (REQ-449). */
function BgpLocalPrefControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const t = useT();
  return (
    <div style={{ marginBottom: 16, fontFamily: 'inherit' }}>
      <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
        {t(
          `LOCAL_PREF R1 gives routes from R3 (AS65003); routes from R2 get 200.`,
          `R1 が R3（AS65003）からの経路に付ける LOCAL_PREF（R2 からの経路は 200）。`,
        )}
        <input
          type="number"
          min={LOCAL_PREF_RANGE.min}
          max={LOCAL_PREF_RANGE.max}
          step={LOCAL_PREF_RANGE.step}
          value={value}
          data-testid="dynamic-r3-local-pref"
          onChange={(event) => {
            const next = Number(event.target.value);
            if (
              Number.isInteger(next) &&
              next >= LOCAL_PREF_RANGE.min &&
              next <= LOCAL_PREF_RANGE.max
            )
              onChange(next);
          }}
          style={{ minHeight: 44, fontFamily: 'monospace', fontSize: 14, boxSizing: 'border-box' }}
        />
      </label>
    </div>
  );
}

/**
 * What BGP advertises here, read from each router's own configuration. A
 * learner otherwise has to notice by absence that the transit links are missing.
 */
function BgpOriginatedNote({ routers }: { routers: NetlabNode[] }) {
  const t = useT();
  const originated = routers
    .filter((router) => router.data.bgpConfig)
    .map((router) => {
      const networks = router.data.bgpConfig?.networks ?? [];
      return `${router.data.label}: ${networks.length > 0 ? networks.join(', ') : t('none', 'なし')}`;
    })
    .join(' · ');

  return (
    <p
      data-testid="dynamic-bgp-originated"
      style={{
        color: 'var(--netlab-text-secondary)',
        fontSize: 12,
        lineHeight: 1.5,
        margin: '0 0 16px',
      }}
    >
      {t(
        `BGP advertises only the networks each router is configured to originate — ${originated}. The links between routers are not among them, so a link between two other routers does not appear in a router’s table.`,
        `BGP が広告するのは、各ルータに「自分から広告する」と設定したネットワークだけです — ${originated}。ルータ間のリンクはそこに含まれないので、ほかの 2 台の間のリンクは経路表に現れません。`,
      )}
    </p>
  );
}

/** The order BGP compares routes in (RFC 4271 §9.1), as the simulator does. */
function BgpDecisionNote() {
  const t = useT();
  const steps = useBgpSteps();
  return (
    <div
      data-testid="dynamic-bgp-decision"
      style={{
        color: 'var(--netlab-text-secondary)',
        fontSize: 11,
        lineHeight: 1.6,
        marginBottom: 8,
      }}
    >
      <div>
        {t(
          'BGP compares the routes to one network in this order, and stops at the first step that leaves one:',
          'BGP は、1 つのネットワークへの経路をこの順に比べ、1 本に絞れたところで止めます。',
        )}
      </div>
      <ol style={{ margin: '4px 0', paddingLeft: 18 }}>
        {steps.map((step) => (
          <li key={step.id}>{step.text}</li>
        ))}
      </ol>
      <div data-testid="dynamic-bgp-med">
        {t(
          'MED is a neighbouring AS’s hint about which of its links to enter by, so it means nothing between two different ASes: a lower MED from another AS changes nothing. It also stays with the neighbour: it is not passed on to a further AS. The IGP cost is the router’s own distance, inside its AS, to the address the route names as its next hop; a next hop on a link of its own is at 0.',
          'MED は、隣の AS が「自分のどのリンクから入ってほしいか」を伝える目安です。そのため、別の AS どうしでは意味がなく、別の AS から小さい MED が来ても何も変わりません。さらに先の AS へは渡されません。IGP コストは、経路の次ホップのアドレスまでの、AS の中での自分からの距離です。自分のリンクの上にある次ホップなら 0 です。',
        )}
      </div>
    </div>
  );
}

/** What the protocol goes by, in words: its rule, and for BGP the order it compares in. */
function ProtocolRule({ protocol }: { protocol: DynamicProtocol }) {
  const t = useT();
  return (
    <>
      <p
        data-testid="dynamic-summary"
        style={{
          color: 'var(--netlab-text-secondary)',
          fontSize: 12,
          lineHeight: 1.5,
          margin: '8px 0 16px',
        }}
      >
        {t(PROTOCOL_META[protocol].summary, PROTOCOL_META[protocol].summaryJa)}
      </p>
      {protocol === 'bgp' && <BgpDecisionNote />}
    </>
  );
}

/**
 * The same links, each starting at the router nearer C1: the cost list reads
 * "R1 → R3" first, whichever end the canvas draws the link from.
 */
function LinksFromTheLeft({ children }: { children: ReactNode }) {
  const context = useNetlabContext();
  const edges = context.topology.edges.map((edge) =>
    edge.source <= edge.target
      ? edge
      : {
          ...edge,
          source: edge.target,
          target: edge.source,
          sourceHandle: edge.targetHandle ?? null,
          targetHandle: edge.sourceHandle ?? null,
        },
  );
  return (
    <NetlabContext.Provider value={{ ...context, topology: { ...context.topology, edges } }}>
      {children}
    </NetlabContext.Provider>
  );
}

/** The protocol's rule, its costs or origins, and every router's table. */
export function DynamicRouteTable({ protocol }: { protocol: DynamicProtocol }) {
  const t = useT();
  const { topology } = useNetlabContext();
  const routers = topology.nodes.filter((node) => node.data.role === 'router');
  return (
    <div style={{ fontFamily: 'monospace' }}>
      <div style={{ color: PROTOCOL_META[protocol].accent, fontSize: 12, fontWeight: 700 }}>
        {t(
          `${PROTOCOL_META[protocol].label} Route Tables`,
          `${PROTOCOL_META[protocol].label} の経路表`,
        )}
      </div>
      <ProtocolRule protocol={protocol} />
      {protocol === 'ospf' && (
        <div style={{ marginBottom: 16 }}>
          <LinksFromTheLeft>
            <LinkCostsPanel />
          </LinksFromTheLeft>
        </div>
      )}
      {protocol === 'bgp' && <BgpOriginatedNote routers={routers} />}
      <RouterTables />
    </div>
  );
}

function RouterTables() {
  const t = useT();
  const { topology, routeTable } = useNetlabContext();
  const routers = topology.nodes.filter((node) => node.data.role === 'router');
  return (
    <div style={{ fontFamily: 'monospace' }}>
      {routers.map((router) => {
        const routes = [...(routeTable.get(router.id) ?? [])].sort((left, right) =>
          left.destination.localeCompare(right.destination),
        );

        return (
          <section key={router.id} style={{ marginBottom: 18 }}>
            <div style={{ color: 'var(--netlab-text-primary)', fontWeight: 700, marginBottom: 8 }}>
              {router.data.label}
            </div>
            {routes.length === 0 ? (
              <div style={{ color: 'var(--netlab-text-secondary)', fontSize: 12 }}>
                {t('No routes', '経路なし')}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {routes.map((route) => (
                  <div
                    key={`${router.id}-${route.destination}`}
                    data-testid={`dynamic-route-${router.id}-${route.destination}`}
                    style={{
                      border: '1px solid var(--netlab-bg-surface)',
                      borderRadius: 8,
                      padding: 10,
                      background: 'var(--netlab-bg-primary)',
                      fontSize: 11,
                    }}
                  >
                    <div style={{ color: 'var(--netlab-accent-cyan)', fontWeight: 700 }}>
                      {route.destination}
                    </div>
                    <div style={{ color: 'var(--netlab-text-primary)', marginTop: 4 }}>
                      {t('next-hop:', '次ホップ:')}{' '}
                      <span style={{ color: 'var(--netlab-accent-yellow)' }}>
                        {routeNextHops(route)
                          .map((hop) => (hop === 'direct' ? t('direct', '直結') : hop))
                          .join(', ')}
                      </span>
                      {routeNextHops(route).length > 1 && t(' (equal cost)', '（等コスト）')}
                    </div>
                    <div style={{ color: 'var(--netlab-text-secondary)', marginTop: 4 }}>
                      {/* BGP has no metric here: the number it ranks on is the
                          length of the AS path, and MED is not modelled. */}
                      {route.protocol === 'bgp'
                        ? t('AS path length', 'AS パス長')
                        : t('metric', 'メトリック')}{' '}
                      {route.metric} • {route.protocol}/{route.adminDistance}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Where the devices stand on a phone: the wide picture, closer together. Five
 * boxes 80 wide in a row span 448 units, which the default fit, a tenth of the
 * canvas kept clear on each side, drew at 0.73 on a 390px phone: the addresses
 * fell under 7.5px (TC-721). There the canvas keeps a narrow margin instead.
 */
const PHONE_FIT_PADDING = 0.03;
const PHONE_POSITIONS: PhonePositions = {
  c1: { x: 0, y: 100 },
  r1: { x: 92, y: 100 },
  r2: { x: 184, y: 0 },
  r3: { x: 184, y: 200 },
  r4: { x: 276, y: 100 },
  c2: { x: 368, y: 100 },
};

const CANVAS_SCOPE = '[data-dynamic-canvas]';

/**
 * Each router's figure under its box: link speeds, costs, or its AS. A link to
 * R3 leaves R1 and R4 downward, so theirs stand outside it, on a phone below
 * the clients' addresses.
 */
function NotesStyle({ topology }: { topology: NetworkTopology }) {
  const { isNarrow } = useViewport();
  const locale = useGalleryLocale();
  const placeOf = (id: string) => {
    const below = `top:calc(100% + ${isNarrow && (id === 'r1' || id === 'r4') ? 20 : 4}px);`;
    if (id === 'r1') return `${below}right:calc(50% + 8px);`;
    if (id === 'r4') return `${below}left:calc(50% + 8px);`;
    return `${below}left:50%;transform:translateX(-50%);`;
  };
  const css = [...routerNotes(topology)]
    .map(([id, lines]) => {
      const content = lines
        .map((line) => (locale === 'ja' ? line.replace('cost', 'コスト') : line))
        .join('\\A ');
      return (
        `${CANVAS_SCOPE} [data-id="${id}"] [data-testid="topology-node"]::after{` +
        `content:"${content}";position:absolute;${placeOf(id)}` +
        'white-space:pre;pointer-events:none;text-align:center;' +
        'font-family:ui-monospace,monospace;font-size:12px;font-weight:700;line-height:1.3;' +
        'color:var(--netlab-text-primary);}'
      );
    })
    .join('\n');
  return <style>{css}</style>;
}

/** The devices a packet crossed, in order: `C1 → R1 → R4 → C2`. */
function pathOf(trace: PacketTrace): string {
  return trace.hops
    .filter((hop) => !hop.event.startsWith('arp'))
    .map((hop) => hop.nodeLabel)
    .filter((label, at, all) => label !== all[at - 1])
    .join(' → ');
}

/**
 * Sends one UDP packet from C1 to C2 each time `send` goes up, on the network
 * as it then is, and reports its path once it has stopped on the diagram.
 */
function useProbe(send: number, onArrived: (path: string) => void): boolean {
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state } = useSimulation();
  const sent = useRef(send);
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current === send) return;
    sent.current = send;
    const ipOf = (id: string) => topology.nodes.find((node) => node.id === id)?.data.ip ?? '';
    engine.clearTraces();
    void sendPacket(
      buildUdpPacket({
        srcNodeId: 'c1',
        dstNodeId: 'c2',
        srcIp: ipOf('c1'),
        dstIp: ipOf('c2'),
        srcPort: 40000,
        dstPort: 7,
        payload: { layer: 'raw', data: 'hello' },
      }),
    );
  }, [send, topology, engine, sendPacket]);

  const moving = useJourneyInFlight();
  const trace = state.traces.find((candidate) => candidate.packetId === state.currentTraceId);
  const done = trace && trace.status !== 'in-flight' && !moving ? trace : null;
  useEffect(() => {
    if (!done || reported.current === done.packetId) return;
    reported.current = done.packetId;
    onArrived(pathOf(done));
  }, [done, onArrived]);
  return trace !== undefined && done === null;
}

/** What the learner has changed under "Try it yourself". */
interface FreeSettings {
  readonly directLink: boolean;
  readonly cost: number;
  readonly r3LocalPref: number;
  readonly down: readonly string[];
}

const FREE_START: FreeSettings = {
  directLink: false,
  cost: 1,
  r3LocalPref: START_R3_LOCAL_PREF,
  down: [],
};

function freeSetup(protocol: DynamicProtocol, free: FreeSettings): LessonSetup {
  return {
    protocol,
    directLink: protocol === 'rip' && free.directLink,
    r1CostTowardR2: free.cost,
    r3LocalPref: free.r3LocalPref,
    down: free.down,
  };
}

function FreeControls({
  protocol,
  free,
  onChange,
  onSend,
  sending,
  path,
}: {
  protocol: DynamicProtocol;
  free: FreeSettings;
  onChange: (free: FreeSettings) => void;
  onSend: () => void;
  sending: boolean;
  path: string | null;
}) {
  const t = useT();
  const { topology } = useNetlabContext();
  const links = topology.edges.filter(
    (edge) => edge.source.startsWith('r') && edge.target.startsWith('r'),
  );
  return (
    <section
      data-testid="dynamic-free"
      style={{ ...LESSON_CARD, display: 'grid', gap: 12, fontSize: 13, lineHeight: 1.7 }}
    >
      <p style={{ margin: 0 }}>
        {t(
          'Change something, say to yourself where R1 will send, then send a packet and read the tables below.',
          'どこかを変えて、R1 がどこへ送るかを自分で予想してから、パケットを送り、下の経路表を読んでみましょう。',
        )}
      </p>
      {protocol === 'ospf' && (
        <R1CostSelect value={free.cost} onChange={(cost) => onChange({ ...free, cost })} />
      )}
      {protocol === 'bgp' && (
        <BgpLocalPrefControl
          value={free.r3LocalPref}
          onChange={(r3LocalPref) => onChange({ ...free, r3LocalPref })}
        />
      )}
      {protocol === 'rip' && (
        <button
          type="button"
          data-testid="dynamic-direct-link"
          aria-pressed={free.directLink}
          onClick={() =>
            onChange({
              ...free,
              directLink: !free.directLink,
              down: free.down.filter((id) => id !== 'e-r1-r4'),
            })
          }
          style={{ ...lessonChoice(free.directLink), justifySelf: 'start' }}
        >
          {free.directLink ? '✓ ' : ''}
          {t('Direct R1–R4 link, 1 Mbit/s', 'R1–R4 の直接のリンク（1 Mbit/s）')}
        </button>
      )}
      <div>
        <div style={{ marginBottom: 6 }}>
          {t('Fail a link (press again to restore it):', 'リンクを落とす（もう一度押すと戻る）：')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {links.map((edge) => {
            const name = [edge.source, edge.target].sort().join('–').toUpperCase();
            const down = free.down.includes(edge.id);
            return (
              <button
                key={edge.id}
                type="button"
                data-testid={`dynamic-fail-${edge.id}`}
                aria-pressed={down}
                onClick={() =>
                  onChange({
                    ...free,
                    down: down ? free.down.filter((id) => id !== edge.id) : [...free.down, edge.id],
                  })
                }
                style={lessonChoice(down)}
              >
                {down ? t(`✗ ${name} down`, `✗ ${name} 断`) : name}
              </button>
            );
          })}
        </div>
      </div>
      <LessonPinned>
        <button
          type="button"
          data-testid="dynamic-free-send"
          disabled={sending}
          onClick={onSend}
          style={LESSON_TEAL_BUTTON}
        >
          {sending
            ? t('Sending…', '送っています…')
            : t('▶ Send a packet from C1 to C2', '▶ C1 から C2 へパケットを送る')}
        </button>
      </LessonPinned>
      {path !== null && !sending && (
        <div role="status" data-testid="dynamic-free-path">
          {t(`The packet went ${path}.`, `パケットは ${path} と進みました。`)}
          {path.endsWith('C2') ? '' : t(' It never reached C2.', 'C2 には届きませんでした。')}
        </div>
      )}
    </section>
  );
}

type Step = QuestionId | 'free';

function DynamicRoutingLesson({
  protocol,
  step,
  onStep,
  progress,
  onProgress,
  free,
  onFree,
}: {
  protocol: DynamicProtocol;
  step: Step;
  onStep: (step: Step) => void;
  progress: QuestionProgress | null;
  onProgress: (progress: QuestionProgress) => void;
  free: FreeSettings;
  onFree: (free: FreeSettings) => void;
}) {
  const t = useT();
  const { isNarrow } = useViewport();
  const { topology } = useNetlabContext();
  const questions = questionsOf(protocol);
  const at = questions.findIndex((question) => question.id === step);
  const question = questions[at];
  const [send, setSend] = useState(0);
  const [freePath, setFreePath] = useState<string | null>(null);
  const onArrived = useCallback(
    (path: string) => {
      if (!progress) setFreePath(path);
      else if (progress.acted && progress.path === null) onProgress({ ...progress, path });
    },
    [progress, onProgress],
  );
  const sending = useProbe(send, onArrived);
  // The packet was still moving when this question was left: ask again from the choice.
  useEffect(() => {
    if (progress?.acted && progress.path === null) onProgress({ ...progress, acted: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening only
  }, []);
  // A path belongs to the network it was taken on.
  useEffect(() => setFreePath(null), [topology]);
  const revealed = progress?.path != null;
  const next = questions[at + 1];

  return (
    <LessonSplit pinned>
      <LessonCanvas
        pinnedShare={0.5}
        canvas={
          <div data-dynamic-canvas="" style={{ height: '100%' }}>
            <NotesStyle topology={topology} />
            {/* On a phone the zoom buttons covered R3's figures, and a picture
                that fits itself has nothing to zoom. */}
            <NetlabCanvas
              fitViewPadding={isNarrow ? PHONE_FIT_PADDING : 0.1}
              controls={!isNarrow}
            />
          </div>
        }
      />
      <LessonPanel
        defaultWidth={420}
        maxWidth={760}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-border)',
          color: 'var(--netlab-text-primary)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: 12,
            padding: 12,
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div
            role="group"
            aria-label={t('Questions', '質問')}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
          >
            {questions.map((entry, index) => (
              <button
                key={entry.id}
                type="button"
                data-testid={`dynamic-step-${entry.id}`}
                aria-pressed={entry.id === step}
                onClick={() => onStep(entry.id)}
                style={lessonChoice(entry.id === step)}
              >
                {t(`Question ${index + 1}`, `質問 ${index + 1}`)}
              </button>
            ))}
            <button
              type="button"
              data-testid="dynamic-step-free"
              aria-pressed={step === 'free'}
              onClick={() => onStep('free')}
              style={lessonChoice(step === 'free')}
            >
              {t('Try it yourself', '自分で試す')}
            </button>
          </div>
          {question && progress ? (
            <>
              <QuestionCard
                key={question.id}
                question={question}
                number={at + 1}
                total={questions.length}
                progress={progress}
                onChange={onProgress}
                onAct={() => {
                  onProgress({ ...progress, acted: true });
                  setSend((count) => count + 1);
                }}
                onNext={() => onStep(next?.id ?? 'free')}
                nextLabel={
                  next
                    ? t('Next question →', '次の質問へ →')
                    : t('Try it yourself →', '自分で試す →')
                }
              />
              {(revealed || protocol === 'bgp') && (
                <div>
                  <ProtocolRule protocol={protocol} />
                </div>
              )}
              {revealed && (
                <details data-testid="dynamic-all-tables">
                  <summary style={{ cursor: 'pointer', minHeight: 44, fontSize: 13 }}>
                    {t('Every router’s route table now', '今の、すべてのルータの経路表')}
                  </summary>
                  <RouterTables />
                </details>
              )}
            </>
          ) : (
            <>
              <FreeControls
                protocol={protocol}
                free={free}
                onChange={onFree}
                onSend={() => setSend((count) => count + 1)}
                sending={sending}
                path={freePath}
              />
              {protocol === 'bgp' && (
                <LessonChallenges
                  lessonId="dynamic"
                  challenges={dynamicRoutingChallenges(free.r3LocalPref, bgpTopologyFor)}
                />
              )}
              <DynamicRouteTable protocol={protocol} />
            </>
          )}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

/** The protocol an address asks for (`?protocol=bgp`), so a link can open the view it is about. */
export function protocolFromSearch(search: string): DynamicProtocol {
  const asked = new URLSearchParams(search).get('protocol');
  return asked === 'ospf' || asked === 'bgp' ? asked : 'rip';
}

const FIRST_STEPS: Readonly<Record<DynamicProtocol, Step>> = {
  rip: 'rip-speed',
  ospf: 'ospf-cost',
  bgp: 'bgp-policy',
};

export default function DynamicRoutingDemo() {
  const search = useLocation().search;
  const [protocol, setProtocol] = useState<DynamicProtocol>(() => protocolFromSearch(search));
  const [steps, setSteps] = useState(FIRST_STEPS);
  const [answers, setAnswers] = useState<Partial<Record<QuestionId, QuestionProgress>>>({});
  const [free, setFree] = useState(FREE_START);
  const step = steps[protocol];
  const question = questionsOf(protocol).find((entry) => entry.id === step);
  const progress = question ? (answers[question.id] ?? startOf(question)) : null;
  const setup =
    question && progress
      ? (progress.acted ? question.after : question.before)(progress.cost)
      : freeSetup(protocol, free);
  // A new network only when something in it changed, or the question did: the
  // simulator starts afresh with each one, and the packet on screen goes with it.
  const setupKey = JSON.stringify(setup);
  const topology = useMemo(
    () => buildDynamicRoutingTopology(JSON.parse(setupKey) as LessonSetup),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `step` starts afresh on purpose
    [setupKey, step],
  );
  const phone = usePhoneTopology(topology, PHONE_POSITIONS);

  return (
    <DemoShell
      title="Dynamic Routing"
      desc="Compare RIP hop count, OSPF SPF cost, and BGP policy on the same diamond topology"
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: '8px 16px',
            borderBottom: '1px solid var(--netlab-border)',
            background: 'var(--netlab-bg-primary)',
          }}
        >
          {(['rip', 'ospf', 'bgp'] as DynamicProtocol[]).map((option) => {
            const active = option === protocol;
            return (
              <button
                key={option}
                type="button"
                data-testid={`dynamic-protocol-${option}`}
                aria-pressed={active}
                onClick={() => setProtocol(option)}
                style={{
                  border: `1px solid ${active ? PROTOCOL_META[option].accent : 'var(--netlab-border)'}`,
                  background: active
                    ? 'color-mix(in srgb, var(--netlab-bg-primary) 95%, transparent)'
                    : 'var(--netlab-bg-primary)',
                  color: active ? 'var(--netlab-text-primary)' : 'var(--netlab-text-secondary)',
                  padding: '8px 12px',
                  borderRadius: 999,
                  fontFamily: 'monospace',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {PROTOCOL_META[option].label}
              </button>
            );
          })}
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <NetlabProvider key={phone.layout} topology={phone.topology}>
            <SimulationProvider>
              <DynamicRoutingLesson
                key={`${protocol}-${step}`}
                protocol={protocol}
                step={step}
                onStep={(next) => setSteps((now) => ({ ...now, [protocol]: next }))}
                progress={progress}
                onProgress={(next) =>
                  question && setAnswers((now) => ({ ...now, [question.id]: next }))
                }
                free={free}
                onFree={setFree}
              />
            </SimulationProvider>
          </NetlabProvider>
        </div>
      </div>
    </DemoShell>
  );
}
