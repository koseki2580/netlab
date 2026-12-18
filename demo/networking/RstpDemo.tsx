import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import {
  LessonCanvas,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  usePhoneTopology,
} from '../components/LessonPanel';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  MST_INSTANCES,
  blockedLinks,
  rootPortOf,
  rstpRoles,
  rstpTopology,
  withLinkCut,
  type PortRole,
  type RstpRole,
} from './rstpLesson';
import {
  rstpChallenges,
  rstpLessonActions,
  rstpObservation,
  type MstInstanceShown,
} from './rstpChallenges';
import { currentTrace, packetPath } from './simChallengeKit';
import {
  STP_NARROW_CANVAS_HEIGHT,
  STP_PHONE_POSITIONS,
  hideElection,
  type SwitchId,
} from './StpLoopDemo';

/** Four rows of devices on a phone: the tree takes half the height to stay readable. */
const RSTP_PINNED_SHARE = 0.5;

type View = { kind: 'normal' } | { kind: 'cut' } | { kind: 'mst'; instance: 1 | 2 };

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  padding: 12,
  display: 'grid',
  gap: 12,
  alignContent: 'start',
};

const ROLE_WORDS: Record<RstpRole, readonly [string, string]> = {
  root: [
    'Root port — its best way to the root bridge',
    'ルートポート：ルートブリッジへのいちばん良い道',
  ],
  designated: ['Designated port — forwards for its link', '指定ポート：その回線のために転送する'],
  alternate: [
    'Alternate port — blocked: another port is a better way to the root',
    '代替ポート：止めてある。ルートへのもっと良い道がほかにある',
  ],
  disabled: ['Disabled — its link is down', '無効：回線が切れている'],
};

const SWITCH_NAMES: Record<string, string> = {
  'switch-a': 'Switch A',
  'switch-b': 'Switch B',
  'switch-c': 'Switch C',
};
const PORT_FACES: Record<string, string> = { ab: 'B', ac: 'C', ba: 'A', bc: 'C', ca: 'A', cb: 'B' };

/** The ports the first question offers: both ends of the B–C link, and one end of each other link. */
const BLOCKED_OPTIONS: readonly (readonly [string, string, string])[] = [
  ['switch-b:ba', 'Switch B’s port toward Switch A', 'Switch B の、Switch A 側のポート'],
  ['switch-c:ca', 'Switch C’s port toward Switch A', 'Switch C の、Switch A 側のポート'],
  ['switch-b:bc', 'Switch B’s port toward Switch C', 'Switch B の、Switch C 側のポート'],
  ['switch-c:cb', 'Switch C’s port toward Switch B', 'Switch C の、Switch B 側のポート'],
];

/** The root bridge of a tree: the switch with no root port. */
const rootOf = (roles: readonly PortRole[]) =>
  SWITCH_NAMES[
    (['switch-a', 'switch-b', 'switch-c'] as SwitchId[]).find(
      (id) => !roles.some((port) => port.switchId === id && port.role === 'root'),
    ) ?? ''
  ] ?? '?';

function RolesTable({ roles, testId }: { roles: readonly PortRole[]; testId: string }) {
  const t = useT();
  return (
    <table data-testid={testId} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
      <tbody>
        {roles.map((port) => (
          <tr
            key={`${port.switchId}:${port.portId}`}
            data-port={`${port.switchId}:${port.portId}`}
            data-role={port.role}
          >
            <td style={{ padding: 4, whiteSpace: 'nowrap' }}>
              {`${SWITCH_NAMES[port.switchId]} → ${PORT_FACES[port.portId] ?? '?'}`}
            </td>
            <td style={{ padding: 4 }}>{t(...ROLE_WORDS[port.role])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A ping from Host A to Host C on the tree shown now (normal, A–C cut, or an
 * MST instance), and the challenges the engine's trace checks. Each view has
 * its own engine, so a goal is reached only by a ping sent in that view.
 */
function RstpPing({ instance }: { instance: MstInstanceShown | null }) {
  const t = useT();
  const { engine, sendPacket, state } = useSimulation();
  const { topology } = useNetlabContext();
  const { pingAC } = rstpLessonActions(engine, sendPacket, topology);
  const trace = currentTrace(state);
  // The path and the goals wait until the packet has been seen arriving (REQ-662).
  const inFlight = useJourneyInFlight();

  return (
    <>
      <div style={LESSON_CARD} data-testid="rstp-ping">
        <div style={LESSON_LABEL}>{t('Send a ping', 'ping を送る')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            'The simulator forwards it over the tree shown now: try it before and after cutting a link, and in each MST instance.',
            'シミュレータは、いま表示しているツリーで転送します。回線を切る前と後、MST の各インスタンスで試してみましょう。',
          )}
        </p>
        <LessonPinned>
          <button
            type="button"
            data-testid="rstp-ping-ac"
            disabled={inFlight}
            style={inFlight ? LESSON_TEAL_BUTTON_DISABLED : LESSON_TEAL_BUTTON}
            onClick={() => void pingAC()}
          >
            {inFlight
              ? t('Sending…', '送信中…')
              : t('▶ Ping Host A → Host C', '▶ Host A → Host C に ping')}
          </button>
        </LessonPinned>
        {trace && !inFlight ? (
          <p
            data-testid="rstp-ping-path"
            data-status={trace.status}
            style={{ margin: '8px 0 0', fontFamily: 'monospace' }}
          >
            {`${packetPath(trace, topology).join(' → ')} (${
              trace.status === 'delivered' ? t('delivered', '届いた') : t('dropped', '落ちた')
            })`}
          </p>
        ) : null}
      </div>
      <LessonChallenges
        lessonId="rstp"
        challenges={rstpChallenges(rstpObservation(state, topology, instance))}
        pending={inFlight}
      />
    </>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function RstpLesson() {
  const t = useT();
  const [view, setView] = useState<View>({ kind: 'normal' });
  const [guess, setGuess] = useState<string | null>(null);
  const [blockedGuess, setBlockedGuess] = useState<string | null>(null);
  // Until the learner has said which port rests, nothing names or draws the tree (REQ-662).
  const [built, setBuilt] = useState(false);
  const normal = useMemo(() => rstpTopology(), []);
  const unbuilt = useMemo(() => hideElection(normal), [normal]);
  const cut = useMemo(() => withLinkCut('switch-c', 'ca'), []);
  const topology =
    view.kind === 'normal'
      ? normal
      : view.kind === 'cut'
        ? cut
        : rstpTopology(MST_INSTANCES[view.instance - 1]!.priorities);
  const roles = useMemo(() => rstpRoles(topology), [topology]);
  const normalRoles = useMemo(() => rstpRoles(normal), [normal]);
  const cutRoles = useMemo(() => rstpRoles(cut), [cut]);
  const newRoot = rootPortOf(cutRoles, 'switch-c');
  const key = view.kind === 'mst' ? `mst-${view.instance}` : view.kind;
  const instance = view.kind === 'mst' ? MST_INSTANCES[view.instance - 1]! : null;
  // The roles of the tree the ping is forwarded by: an MST instance's own, else
  // the single tree with every link up (the cut is shown in its own card).
  const shownRoles = instance ? roles : normalRoles;
  const blocked = normalRoles.find((port) => port.role === 'alternate');
  const blockedPort = blocked ? `${blocked.switchId}:${blocked.portId}` : undefined;
  const phone = usePhoneTopology(built ? topology : unbuilt, STP_PHONE_POSITIONS);

  return (
    <NetlabProvider key={`${built ? key : 'unbuilt'}-${phone.layout}`} topology={phone.topology}>
      <SimulationProvider>
        {/* Pinned: on a phone the tree stays in view while the panel's verdicts are read. */}
        <LessonSplit pinned>
          <LessonCanvas
            narrowHeight={STP_NARROW_CANVAS_HEIGHT}
            pinnedShare={RSTP_PINNED_SHARE}
            canvas={<NetlabCanvas />}
          />
          <LessonPanel defaultWidth={460} maxWidth={720} style={PANEL_STYLE}>
            <div style={LESSON_CARD}>
              <div style={LESSON_LABEL}>{t('RSTP port roles', 'RSTP のポートの役割')}</div>
              <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
                {t(
                  'Three switches in a loop would pass a broadcast round for ever, so spanning tree blocks one port. The switch with the lowest bridge ID (priority, then MAC address) is the root: Switch A, whose priority is 4096. B and C both have 32768, and B’s MAC address is lower than C’s. All links are equally fast. Each other switch keeps its shortest way to the root; on a link nobody needs for that, the switch with the lower bridge ID keeps its port open and the other end is blocked.',
                  '3 台のスイッチが輪になっていると、ブロードキャストがいつまでも回り続けます。そこでスパニングツリーはポートを 1 つ止めます。ブリッジ ID（優先度、同じなら MAC アドレス）がいちばん小さいスイッチがルートで、ここでは優先度 4096 の Switch A です。B と C はどちらも 32768 で、MAC アドレスは B の方が小さいです。回線の速さはすべて同じです。ほかのスイッチは、ルートへのいちばん短い道を残します。その道に使われない回線では、ブリッジ ID が小さいスイッチのポートが開いたままになり、反対側が止まります。',
                )}
              </p>
              <p style={{ margin: '0 0 8px', lineHeight: 1.7, fontWeight: 700 }}>
                {t('Which port ends up blocked?', '止まるのはどのポートでしょう？')}
              </p>
              <div
                role="radiogroup"
                aria-label={t('Which port ends up blocked?', '止まるのはどのポートでしょう？')}
                style={{ display: 'grid', gap: 6, marginBottom: 10 }}
              >
                {BLOCKED_OPTIONS.map(([id, en, ja]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={blockedGuess === id}
                    data-testid={`rstp-blocked-${id.replace(':', '-')}`}
                    disabled={built}
                    onClick={() => setBlockedGuess(id)}
                    style={{ ...lessonChoice(blockedGuess === id), textAlign: 'left' }}
                  >
                    {predictionMark(id, blockedGuess, blockedPort, built)}
                    {t(en, ja)}
                  </button>
                ))}
              </div>
              {built ? (
                <>
                  <p
                    role="status"
                    data-testid="rstp-blocked-verdict"
                    data-right={String(blockedGuess === blockedPort)}
                    style={{ margin: '0 0 10px', lineHeight: 1.7 }}
                  >
                    <strong>
                      {blockedGuess === blockedPort
                        ? t('As you predicted. ', '予想どおりです。')
                        : t('Not what you predicted. ', '予想とちがいました。')}
                    </strong>
                    {t(
                      'B and C each reach A over their own link, so the B–C link is the spare one. Both ends are equally far from the root; B has the lower MAC address, so its port stays open and C’s port toward B is blocked. RSTP (802.1w) calls that port an alternate port.',
                      'B と C はそれぞれ自分の回線で A に届くので、余るのは B–C の回線です。両端はルートから同じ遠さですが、MAC アドレスの小さい B のポートが開いたままになり、C の B 側のポートが止まります。RSTP（802.1w）はこのポートを「代替ポート」と呼びます。',
                    )}
                  </p>
                  <p
                    data-testid="rstp-roles-tree"
                    style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 14 }}
                  >
                    {instance
                      ? t(
                          `MST instance ${instance.id} (VLAN ${instance.vlans}) — root: ${rootOf(shownRoles)}`,
                          `MST インスタンス ${instance.id}（VLAN ${instance.vlans}）— ルート：${rootOf(shownRoles)}`,
                        )
                      : t(
                          `Single tree (instance 0, CIST), every link up — root: ${rootOf(shownRoles)}`,
                          `1 本のツリー（インスタンス 0、CIST）、すべての回線がつながった状態 — ルート：${rootOf(shownRoles)}`,
                        )}
                  </p>
                  <RolesTable roles={shownRoles} testId="rstp-roles" />
                </>
              ) : (
                <LessonPinned>
                  <button
                    type="button"
                    data-testid="rstp-build"
                    disabled={blockedGuess === null}
                    style={blockedGuess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
                    onClick={() => setBuilt(true)}
                  >
                    {blockedGuess
                      ? t('Build the tree', 'ツリーを作る')
                      : t('Predict first', '先に予想を選んでください')}
                  </button>
                </LessonPinned>
              )}
            </div>

            {built ? (
              <>
                <RstpPing instance={instance} />

                <div style={LESSON_CARD} data-testid="rstp-cut">
                  <div style={LESSON_LABEL}>
                    {t('When the root port’s link fails', 'ルートポートの回線が切れたら')}
                  </div>
                  <p style={{ margin: '0 0 8px', lineHeight: 1.7, fontWeight: 700 }}>
                    {t(
                      'The link between Switch A and Switch C is cut. Which port becomes Switch C’s way to the root?',
                      'Switch A と Switch C のあいだの回線が切れます。Switch C のルートへの道になるのは、どのポートでしょう？',
                    )}
                  </p>
                  <div
                    role="radiogroup"
                    aria-label={t('Your prediction', '予想')}
                    style={{ display: 'grid', gap: 6 }}
                  >
                    {[
                      {
                        id: 'cb',
                        en: 'Switch C’s port toward Switch B',
                        ja: 'Switch C の、Switch B 側のポート',
                      },
                      {
                        id: 'ch',
                        en: 'Switch C’s port toward its host',
                        ja: 'Switch C の、ホスト側のポート',
                      },
                      {
                        id: 'none',
                        en: 'None: Switch C is cut off',
                        ja: 'ない：Switch C は孤立する',
                      },
                    ].map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={guess === option.id}
                        data-testid={`rstp-guess-${option.id}`}
                        disabled={view.kind === 'cut'}
                        onClick={() => setGuess(option.id)}
                        style={{ ...lessonChoice(guess === option.id), textAlign: 'left' }}
                      >
                        {predictionMark(option.id, guess, newRoot, view.kind === 'cut')}
                        {t(option.en, option.ja)}
                      </button>
                    ))}
                  </div>
                  {view.kind === 'cut' ? (
                    <div
                      data-testid="rstp-cut-result"
                      data-right={String(guess === newRoot)}
                      role="status"
                      style={{ marginTop: 10 }}
                    >
                      <p style={{ margin: 0, fontWeight: 700 }}>
                        {guess === newRoot
                          ? t('As you predicted.', '予想どおりです。')
                          : t('Not what you predicted.', '予想とちがいました。')}
                      </p>
                      <RolesTable roles={cutRoles} testId="rstp-roles-after" />
                      <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
                        {t(
                          'Switch C’s alternate path, through Switch B, is now its root port, and nothing needs blocking. With RSTP the alternate port moves to forwarding at once — well under a second on a real switch. Classic 802.1D spanning tree has no alternate role: after a failure it waits through listening and learning (15 s each by default, plus up to 20 s of max age when the failure is not seen directly), 30 to 50 seconds with no traffic. The simulator has no clock: these times are the standards’ defaults.',
                          'Switch C の代わりの道（Switch B 経由）がルートポートになり、止めるポートはなくなりました。RSTP では、代替ポートがすぐに転送を始めます（実機では 1 秒もかかりません）。昔の 802.1D のスパニングツリーには代替ポートの役割がなく、障害のあと listening と learning をそれぞれ待ち（既定で 15 秒ずつ、障害を直接検知できないときはさらに max age の最大 20 秒）、30〜50 秒のあいだ通信が止まります。シミュレータには時計がないので、これらの時間は規格の既定値です。',
                        )}
                      </p>
                      <button
                        type="button"
                        data-testid="rstp-restore"
                        style={{ ...LESSON_BUTTON, marginTop: 8 }}
                        onClick={() => {
                          setView({ kind: 'normal' });
                          setGuess(null);
                        }}
                      >
                        {t('Reconnect the link', '回線をつなぎ直す')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="rstp-cut-link"
                      disabled={!guess}
                      style={{
                        ...(guess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
                        marginTop: 10,
                      }}
                      onClick={() => setView({ kind: 'cut' })}
                    >
                      {guess
                        ? t('Cut the A–C link', 'A–C の回線を切る')
                        : t('Predict first', '先に予想を選んでください')}
                    </button>
                  )}
                </div>

                <div style={LESSON_CARD} data-testid="rstp-mst">
                  <div style={LESSON_LABEL}>MSTP (802.1s)</div>
                  <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
                    {t(
                      'One spanning tree leaves one link idle for every VLAN. MSTP runs several trees (instances), each for a group of VLANs, and each can have a different root, so different links rest in different instances and every link carries traffic for someone.',
                      'スパニングツリーが 1 つだと、どの VLAN でも同じ回線が休んだままになります。MSTP は、VLAN のまとまりごとに複数のツリー（インスタンス）を動かし、それぞれのルートを変えられます。インスタンスごとに休む回線が変わるので、どの回線もどこかの VLAN の通信を運びます。',
                    )}
                  </p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {MST_INSTANCES.map((instance) => (
                      <button
                        key={instance.id}
                        type="button"
                        data-testid={`rstp-mst-${instance.id}`}
                        aria-pressed={view.kind === 'mst' && view.instance === instance.id}
                        style={lessonChoice(view.kind === 'mst' && view.instance === instance.id)}
                        onClick={() => setView({ kind: 'mst', instance: instance.id })}
                      >
                        {t(
                          `Instance ${instance.id} (VLAN ${instance.vlans})`,
                          `インスタンス ${instance.id}（VLAN ${instance.vlans}）`,
                        )}
                      </button>
                    ))}
                  </div>
                  {view.kind === 'mst' ? (
                    <p data-testid="rstp-mst-blocked" style={{ margin: '8px 0 0' }}>
                      {t(
                        `Root: ${rootOf(roles)}. Resting link: ${blockedLinks(roles).join(', ')}.`,
                        `ルート：${rootOf(roles)}。休んでいる回線：${blockedLinks(roles).join('、')}。`,
                      )}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}
          </LessonPanel>
        </LessonSplit>
      </SimulationProvider>
    </NetlabProvider>
  );
}

export default function RstpDemo() {
  return (
    <DemoShell
      title="RSTP and MSTP"
      desc="Which port a loop of switches blocks, what happens when a link fails, and one tree per group of VLANs"
    >
      <RstpLesson />
    </DemoShell>
  );
}
