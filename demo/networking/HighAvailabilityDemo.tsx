import { useEffect, useMemo, useRef, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { usePacketInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { virtualRouterMac } from '../../src/layers/l3-network/VrrpStateMachine';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges, type Bilingual } from '../components/LessonChallenges';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_PANEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { LessonCanvas, LessonPanel, LessonPinned, LessonSplit } from '../components/LessonPanel';
import {
  R2_DEFAULT_PRIORITY,
  R2_PRIORITY_RANGE,
  haChallenges,
  haMaster,
  haMembers,
} from './haChallenges';
import { haChange, haMasterAfter, haQuestion, haWhy, seconds, type HaChange } from './haFailover';
import { PredictAndSend } from './PredictAndSend';
import {
  LACP_FLOWS,
  LACP_MEMBERS,
  lacpBundle,
  lacpFailAnswer,
  lacpFailWhy,
  lacpFlowPacket,
  lacpHashAnswers,
  lacpHashWhy,
  memberChoice,
  type LacpMember,
} from './haLacp';

const MEMBERS = haMembers();

const VRRP_GROUP = MEMBERS[0]!.config.vrid;
const VRRP_GROUP_HEX = VRRP_GROUP.toString(16).padStart(2, '0');

/** The colour each member of po1 is drawn in, named in the panel's key (REQ-793). */
const MEMBER_COLOUR: Record<LacpMember, string> = {
  'fa0/1': 'var(--netlab-accent-blue)',
  'fa0/2': 'var(--netlab-accent-green)',
};
const MEMBER_COLOUR_NAME: Record<LacpMember, { en: string; ja: string }> = {
  'fa0/1': { en: 'blue', ja: '青' },
  'fa0/2': { en: 'green', ja: '緑' },
};

/**
 * The lesson's diagram. Both routers carry VRRP group 10 on their LAN
 * interface; the engine elects the master among those up and lets it alone
 * answer for 10.10.0.1 with the virtual MAC (REQ-802). `masterId` only names
 * the routers on the diagram, which follows the lesson's failover clock.
 */
export function haTopology(
  masterDown: boolean,
  r2Priority: number,
  masterId: string | undefined,
  fa01Down: boolean,
): NetworkTopology {
  const members = haMembers(r2Priority);
  return {
    nodes: [
      {
        id: 'r1',
        type: 'router',
        position: { x: 120, y: 170 },
        data: {
          label: masterDown ? 'R1 down' : masterId === 'r1' ? 'R1 master' : 'R1 backup',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'r1-lan',
              name: 'lan',
              ipAddress: '10.10.0.2',
              prefixLength: 24,
              macAddress: '02:00:00:00:01:01',
              vrrp: members[0]!.config,
            },
          ],
        },
      },
      {
        id: 'r2',
        type: 'router',
        position: { x: 120, y: 330 },
        data: {
          label: masterId === 'r2' ? 'R2 master' : 'R2 backup',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'r2-lan',
              name: 'lan',
              ipAddress: '10.10.0.3',
              prefixLength: 24,
              macAddress: '02:00:00:00:02:01',
              vrrp: members[1]!.config,
            },
          ],
        },
      },
      {
        id: 'sw1',
        type: 'switch',
        position: { x: 430, y: 250 },
        data: {
          label: 'Access pair',
          role: 'switch',
          layerId: 'l2',
          ports: [
            {
              id: 'fa0/1',
              name: 'fa0/1',
              macAddress: '02:00:00:00:10:01',
              lacp: {
                key: 100,
                systemId: '02:00:00:00:10:ff',
                mode: 'active',
                fastTimer: true,
                channelId: 'po1',
              },
            },
            {
              id: 'fa0/2',
              name: 'fa0/2',
              macAddress: '02:00:00:00:10:02',
              lacp: {
                key: 100,
                systemId: '02:00:00:00:10:ff',
                mode: 'active',
                fastTimer: true,
                channelId: 'po1',
              },
            },
          ],
        },
      },
      {
        id: 'server',
        type: 'server',
        position: { x: 710, y: 250 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '10.10.0.20',
          mac: '02:00:00:00:20:20',
        },
      },
    ],
    edges: [
      { id: 'r1-sw', source: 'r1', target: 'sw1', data: { state: masterDown ? 'down' : 'up' } },
      { id: 'r2-sw', source: 'r2', target: 'sw1' },
      // po1's two members, side by side (REQ-784, REQ-793). po1 stays up
      // while one of them is up.
      ...LACP_MEMBERS.map((member) => ({
        id: `po1-${memberChoice(member)}`,
        source: 'sw1',
        target: 'server',
        sourceHandle: member,
        style: { stroke: MEMBER_COLOUR[member], strokeWidth: 3 },
        data: { state: fa01Down && member === 'fa0/1' ? ('down' as const) : ('up' as const) },
      })),
    ],
    areas: [],
    routeTables: new Map(),
  };
}

/** The clock's refresh: fine enough to read a tenth of a second. */
const TICK_MS = 100;

/** The time since R1 failed or returned, until the new master's timer ends. */
function useElapsed(change: HaChange | null): number {
  const [elapsed, setElapsed] = useState(0);
  const [timed, setTimed] = useState(change);
  if (timed !== change) {
    setTimed(change);
    setElapsed(0);
  }
  useEffect(() => {
    if (!change || change.ms === 0) return undefined;
    const started = performance.now();
    const timer = setInterval(() => {
      const now = Math.min(performance.now() - started, change.ms);
      setElapsed(now);
      if (now >= change.ms) clearInterval(timer);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [change]);
  return timed === change ? elapsed : 0;
}

/** The waiting router's Master Down timer, with the advertisements it did not hear (or ignored). */
function FailoverClock({ change, elapsed }: { change: HaChange; elapsed: number }) {
  const t = useT();
  const failed = change.kind === 'fail';
  const waiting = failed ? 'R2' : 'R1';
  const done = elapsed >= change.ms;
  const at = (ms: number) => `${(ms / change.ms) * 100}%`;
  return (
    <div style={LESSON_CARD} data-testid="ha-clock" data-done={String(done)}>
      <div style={LESSON_LABEL}>
        {t(`${waiting}’s Master Down timer`, `${waiting} の Master Down タイマー`)}
      </div>
      <div style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: 700 }}>
        {seconds(elapsed)} / {seconds(change.ms)} s
      </div>
      <div
        style={{
          position: 'relative',
          height: 14,
          margin: '6px 0 2px',
          border: '1px solid var(--netlab-border-strong)',
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: at(elapsed),
            height: '100%',
            background: failed ? 'var(--netlab-accent-red)' : 'var(--netlab-accent-green)',
          }}
        />
        {[1000, 2000, 3000].map((ms) => (
          <span
            key={ms}
            style={{
              position: 'absolute',
              left: at(ms),
              top: 0,
              bottom: 0,
              borderLeft: '2px dashed var(--netlab-text-primary)',
            }}
          />
        ))}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6 }}>
        {failed
          ? t(
              `The dashed lines are the seconds at which R1’s next advertisements were due. Missed so far: ${Math.min(3, Math.floor(elapsed / 1000))}.`,
              `点線は、R1 の次の広告が届くはずだった時刻（1 秒ごと）です。届かなかった回数：${Math.min(3, Math.floor(elapsed / 1000))}`,
            )
          : t(
              `The dashed lines are R2’s advertisements, which R1 ignores: their priority, ${change.r2Priority}, is lower than its own.`,
              `点線は R2 の広告です。優先度 ${change.r2Priority} が自分より低いので、R1 は無視します。`,
            )}
      </div>
      <div style={{ fontWeight: 700, marginTop: 4 }} data-testid="ha-gateway">
        {haMasterAfter(change, elapsed) === null
          ? t('Nobody answers for 10.10.0.1.', '10.10.0.1 にはだれも応答しません。')
          : t(
              `${haMasterAfter(change, elapsed)!.toUpperCase()} answers for 10.10.0.1.`,
              `10.10.0.1 には ${haMasterAfter(change, elapsed)!.toUpperCase()} が応答します。`,
            )}
      </div>
    </div>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function HaLesson() {
  const t = useT();
  const [change, setChange] = useState<HaChange | null>(null);
  /** The first failure, which the question is about. */
  const [answered, setAnswered] = useState<HaChange | null>(null);
  const [memberDown, setMemberDown] = useState(false);
  /** The flows the LACP part last asked to send, and the last send that has stopped (REQ-800). */
  const [lacpSend, setLacpSend] = useState<LacpSend | null>(null);
  const [lacpDone, setLacpDone] = useState(-1);
  const lacpSending = lacpSend !== null && lacpDone !== lacpSend.seq;
  const [r2Priority, setR2Priority] = useState<number>(R2_DEFAULT_PRIORITY);
  const elapsed = useElapsed(change);
  const masterDown = change?.kind === 'fail';
  const running = change !== null && elapsed < change.ms;
  // While a timer runs the group is in between; otherwise it is as elected.
  const master = running
    ? haMasterAfter(change, elapsed)
    : (haMaster(r2Priority, masterDown)?.nodeId ?? null);
  const currentTopology = useMemo(
    () => haTopology(masterDown, r2Priority, master ?? undefined, memberDown),
    [masterDown, r2Priority, master, memberDown],
  );
  const fail = () => {
    const next = haChange('fail', r2Priority);
    setChange(next);
    setAnswered((first) => first ?? next);
  };
  const settled = change !== null && !running;
  const firstRunning = running && change === answered;

  return (
    <LessonSplit pinned>
      {/* The provider reads its topology once; keyed by the failure state, the
          canvas is drawn again so its labels and link states follow a failover
          and a failed member of po1. */}
      <LessonCanvas
        canvas={
          <NetlabProvider key={`${masterDown}-${master}-${memberDown}`} topology={currentTopology}>
            <SimulationProvider>
              <NetlabCanvas />
              <LacpSender
                request={lacpSend}
                done={lacpDone}
                gateway={master ?? 'r1'}
                onDone={setLacpDone}
              />
            </SimulationProvider>
          </NetlabProvider>
        }
      />
      <LessonPanel
        defaultWidth={440}
        maxWidth={720}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 12 }}
        >
          <div data-testid="lesson-brief" style={{ ...LESSON_CARD, fontSize: 13, lineHeight: 1.7 }}>
            <strong>{t('One gateway, two routers', '1 つのゲートウェイ、2 台のルータ')}</strong>
            <div>
              {t(
                `VRRP: R1 (10.10.0.2, priority ${MEMBERS[0]!.config.priority}) and R2 (10.10.0.3, priority ${r2Priority}) form VRRP group 10 and share one virtual gateway, 10.10.0.1. Hosts only ever use 10.10.0.1. The router with the higher priority is the master: it answers for that address and sends an advertisement every second. The other is the backup and only listens. (RFC 9568 now calls the master “Active”.)`,
                `VRRP：R1（10.10.0.2、優先度 ${MEMBERS[0]!.config.priority}）と R2（10.10.0.3、優先度 ${r2Priority}）は VRRP グループ 10 を組み、1 つの仮想ゲートウェイ 10.10.0.1 を共有します。ホストが使うのは常に 10.10.0.1 だけです。優先度の高い方がマスタで、このアドレスに応答し、1 秒ごとに広告を送ります。もう一方はバックアップで、聞いているだけです（RFC 9568 では、マスタを「Active」と呼びます）。`,
              )}
            </div>
          </div>
          <PredictAndSend
            prefix="ha"
            questions={[
              haQuestion(answered?.r2Priority ?? r2Priority, firstRunning ? null : answered),
            ]}
            sendLabel={{ en: 'Fail R1', ja: 'R1 を落とす' }}
            sendingLabel={{ en: 'The clock is running…', ja: '時間を計っています…' }}
            onSend={fail}
            onAgain={() => {
              setChange(null);
              setAnswered(null);
            }}
            revealed={answered !== null && !firstRunning}
            sending={firstRunning}
            why={settled ? haWhy(change) : undefined}
            judged={change === answered}
          />
          {change && change.ms > 0 ? <FailoverClock change={change} elapsed={elapsed} /> : null}
          {answered ? (
            <LessonPinned order={1}>
              <button
                type="button"
                data-testid="ha-fail-gateway"
                disabled={running}
                style={{ ...LESSON_BUTTON, minHeight: 44, ...(running ? { opacity: 0.5 } : {}) }}
                onClick={() => (masterDown ? setChange(haChange('restore', r2Priority)) : fail())}
              >
                {masterDown
                  ? t('Bring R1 back', 'R1 を戻す')
                  : t('Fail R1 again', 'R1 をまた落とす')}
              </button>
            </LessonPinned>
          ) : null}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {t('R2 priority', 'R2 の優先度')}
            <input
              type="range"
              min={R2_PRIORITY_RANGE.min}
              max={R2_PRIORITY_RANGE.max}
              value={r2Priority}
              disabled={running}
              data-testid="ha-r2-priority"
              onChange={(event) => {
                setR2Priority(Number(event.target.value));
                // R1 is back and a new election starts: the old timer no longer explains it.
                if (change?.kind === 'restore') setChange(null);
              }}
              style={{ minHeight: 44 }}
            />
            <span style={{ fontFamily: 'monospace' }}>{r2Priority}</span>
          </label>
          <div style={LESSON_PANEL}>
            <h3 style={{ marginTop: 0 }}>
              {t('VRRP first-hop gateway', 'VRRP によるゲートウェイの冗長化')}
            </h3>
            <div data-testid="vrrp-master">
              {t('Master: ', 'マスタ: ')}
              {master?.toUpperCase() ?? t('none', 'なし')}
            </div>
            <div data-testid="virtual-mac">
              {t('Virtual MAC: ', '仮想 MAC: ')}
              {virtualRouterMac(MEMBERS[0]!.config)}
            </div>
            <div
              data-testid="virtual-mac-note"
              style={{ marginTop: 6, fontSize: 12, lineHeight: 1.7 }}
            >
              {t(
                `A VRRP virtual MAC is 00:00:5e:00:01 followed by the group number in hexadecimal. This is VRRP group ${VRRP_GROUP}, and group ${VRRP_GROUP} is ${VRRP_GROUP_HEX} in hexadecimal.`,
                `VRRP の仮想 MAC は、00:00:5e:00:01 の後ろにグループ番号を 16 進数で付けたものです。ここは VRRP グループ ${VRRP_GROUP} で、16 進数ではグループ ${VRRP_GROUP} は ${VRRP_GROUP_HEX} です。`,
              )}
            </div>
          </div>
          <LessonChallenges
            lessonId="ha"
            challenges={haChallenges({ r2Priority, r1Down: masterDown })}
            pending={running || lacpSending}
          />
          <LacpPanel
            held={running}
            memberDown={memberDown}
            setMemberDown={setMemberDown}
            sending={lacpSending}
            send={(flows) => setLacpSend((last) => ({ seq: (last?.seq ?? 0) + 1, flows }))}
          />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

type FlowId = (typeof LACP_FLOWS)[number]['id'];

/** A press of the LACP part's button: the flows to send, one after the other. */
interface LacpSend {
  readonly seq: number;
  readonly flows: readonly FlowId[];
}

/**
 * Sends the LACP part's flows through the simulation engine (REQ-800), each
 * once the one before has stopped on the diagram, so the learner sees flow A
 * cross its member and then flow B cross its own. Tells `onDone` when the last
 * has stopped. Inside the diagram's provider, which is drawn again when a
 * member fails: a send already done is not sent again.
 */
function LacpSender({
  request,
  done,
  gateway,
  onDone,
}: {
  request: LacpSend | null;
  done: number;
  gateway: string;
  onDone: (seq: number) => void;
}) {
  const { sendPacket } = useSimulation();
  const [sent, setSent] = useState<{ seq: number; index: number } | null>(null);
  const inFlight = usePacketInFlight(sent ? `lacp-${sent.seq}-${sent.index}` : null);
  const asked = useRef<string | null>(null);
  const sendAt = (seq: number, index: number) => {
    const key = `${seq}-${index}`;
    if (!request || asked.current === key) return;
    asked.current = key;
    void sendPacket(lacpFlowPacket(request.flows[index]!, gateway, seq * 10 + index)).then(() =>
      setSent({ seq, index }),
    );
  };
  useEffect(() => {
    if (request && request.seq !== done && sent?.seq !== request.seq) sendAt(request.seq, 0);
  });
  useEffect(() => {
    if (!request || !sent || sent.seq !== request.seq || inFlight) return;
    if (sent.index + 1 < request.flows.length) sendAt(sent.seq, sent.index + 1);
    else if (done !== sent.seq) onDone(sent.seq);
  });
  return null;
}

/** Where flow A may go when fa0/1 fails: the member left, nowhere until fa0/1 returns, or nowhere at all. */
const FAIL_CHOICES = [
  { id: 'fa0-2', en: 'To fa0/2, the member left', ja: '残ったメンバ fa0/2 へ' },
  { id: 'fa0-1', en: 'It waits for fa0/1 to come back', ja: 'fa0/1 が戻るまで待つ' },
  {
    id: 'none',
    en: 'Nowhere: po1 goes down with fa0/1',
    ja: 'どこへも行けない（fa0/1 と一緒に po1 も落ちる）',
  },
] as const;

/** One question with its choices, marked once the answer is known. */
function LacpQuestion({
  testId,
  question,
  choices,
  guess,
  answer,
  revealed,
  marked = revealed,
  onGuess,
}: {
  testId: string;
  question: string;
  choices: readonly { id: string; label: string }[];
  guess: string | undefined;
  answer: string;
  /** Locked: the prediction is made. */
  revealed: boolean;
  /** The right answer is marked; not while the packet that shows it is on its way. */
  marked?: boolean;
  onGuess: (id: string) => void;
}) {
  return (
    <div style={{ marginBottom: 10 }}>
      <p style={{ margin: '0 0 6px', fontWeight: 700, lineHeight: 1.6 }}>{question}</p>
      <div role="radiogroup" aria-label={question} style={{ display: 'grid', gap: 6 }}>
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={guess === choice.id}
            data-testid={`${testId}-${choice.id}`}
            disabled={revealed}
            onClick={() => onGuess(choice.id)}
            style={{ ...lessonChoice(guess === choice.id), textAlign: 'left' }}
          >
            {predictionMark(choice.id, guess, marked ? answer : undefined, marked)}
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The verdict on a prediction, with the reason. */
function LacpVerdict({ testId, right, why }: { testId: string; right: boolean; why: Bilingual }) {
  const t = useT();
  return (
    <div
      role="status"
      data-testid={testId}
      data-right={String(right)}
      style={{ marginTop: 10, lineHeight: 1.7 }}
    >
      <strong>
        {right
          ? t('As you predicted. ', '予想どおりです。')
          : t('Not what you predicted. ', '予想とちがいました。')}
      </strong>
      {t(why.en, why.ja)}
    </div>
  );
}

/**
 * po1 (REQ-793 to REQ-795): which member each flow is hashed onto, then where
 * flow A goes when fa0/1 fails, each predicted first. The members are the two
 * links on the diagram. Hashing sends flow A and then flow B through the
 * simulation engine, and failing fa0/1 sends flow A again (REQ-800): each is
 * seen crossing its member, and what the lesson says waits until it stops.
 */
function LacpPanel({
  held,
  memberDown,
  setMemberDown,
  sending,
  send,
}: {
  /** The gateway is changing over (the VRRP clock runs): nothing is sent until it settles (REQ-804). */
  held: boolean;
  memberDown: boolean;
  setMemberDown: (down: boolean) => void;
  /** Whether a flow sent by this part is still on its way. */
  sending: boolean;
  send: (flows: readonly FlowId[]) => void;
}) {
  const t = useT();
  const [guesses, setGuesses] = useState<Partial<Record<FlowId, string>>>({});
  const [hashed, setHashed] = useState(false);
  const [failGuess, setFailGuess] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  // Nothing about where a flow went shows while its packet is on its way.
  const hashShown = hashed && (failed || !sending);
  const failShown = failed && !sending;
  const answers = lacpHashAnswers();
  const failAnswer = lacpFailAnswer();
  const bundle = lacpBundle(memberDown);
  const activeMembers = bundle.members.filter((member) => member.up);
  const ready = !held && LACP_FLOWS.every((flow) => guesses[flow.id] !== undefined);
  const failReady = !held && failGuess !== undefined;
  const hashRight = LACP_FLOWS.every((flow) => guesses[flow.id] === answers[flow.id]);
  const memberChoices = LACP_MEMBERS.map((member) => ({
    id: memberChoice(member),
    label: `${member} (${t(MEMBER_COLOUR_NAME[member].en, MEMBER_COLOUR_NAME[member].ja)})`,
  }));
  const again = () => {
    setGuesses({});
    setHashed(false);
    setFailGuess(undefined);
    setFailed(false);
    setMemberDown(false);
  };

  return (
    <div style={LESSON_PANEL}>
      <h3 style={{ marginTop: 0 }}>
        {t('LACP port-channel', 'LACP によるリンク束ね（ポートチャネル）')}
      </h3>
      <div style={{ fontSize: 13, lineHeight: 1.7 }}>
        {t(
          'LACP (IEEE 802.1AX) bundles the two links between the switch and the server, fa0/1 and fa0/2, into one logical link, po1. Both are on the diagram. Each end of po1 puts every flow it sends on one member, chosen by a hash of the flow’s addresses and ports, so a flow’s packets stay in order. Flows A and B are two replies from the server that differ only in the client port.',
          'LACP（IEEE 802.1AX）は、スイッチとサーバの間の 2 本のリンク fa0/1 と fa0/2 を、1 本の論理リンク po1 に束ねます。図には 2 本とも描いてあります。po1 の両端は、送る通信ごとにアドレスとポート番号のハッシュで 1 本のメンバを選ぶので、1 つの通信のパケットは順番が入れ替わりません。通信 A と B はサーバからの 2 つの応答で、クライアント側のポート番号だけが違います。',
        )}
      </div>
      <div
        data-testid="ha-lacp-key"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '8px 0' }}
      >
        {LACP_MEMBERS.map((member) => (
          <span
            key={member}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontFamily: 'monospace',
              fontSize: 13,
            }}
          >
            <svg width="28" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="28" y2="4" stroke={MEMBER_COLOUR[member]} strokeWidth="3" />
            </svg>
            {t(
              `${member}: ${MEMBER_COLOUR_NAME[member].en} line`,
              `${member}：${MEMBER_COLOUR_NAME[member].ja}の線`,
            )}
          </span>
        ))}
      </div>
      <div data-testid="member-count">
        {activeMembers.length}
        {t(
          activeMembers.length === 1 ? ' active member' : ' active members',
          ' 本のメンバが稼働中',
        )}
      </div>
      <div style={{ ...LESSON_CARD, marginTop: 8 }} data-testid="ha-lacp-predict">
        <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
        {LACP_FLOWS.map((flow) => {
          const what = `${flow.key.srcIp}:${flow.key.srcPort} → ${flow.key.dstIp}:${flow.key.dstPort}`;
          return (
            <LacpQuestion
              key={flow.id}
              testId={`ha-lacp-guess-${flow.id.toLowerCase()}`}
              question={t(
                `Which member does flow ${flow.id} (${what}) use?`,
                `通信 ${flow.id}（${what}）はどのメンバを使う？`,
              )}
              choices={memberChoices}
              guess={guesses[flow.id]}
              answer={answers[flow.id]}
              revealed={hashed}
              marked={hashShown}
              onGuess={(id) => setGuesses((now) => ({ ...now, [flow.id]: id }))}
            />
          );
        })}
        {hashed && !hashShown ? (
          <button
            type="button"
            data-testid="ha-lacp-sending"
            disabled
            style={LESSON_TEAL_BUTTON_DISABLED}
          >
            {t('Sending flows A and B…', '通信 A と B を送っています…')}
          </button>
        ) : hashed ? (
          <button
            type="button"
            data-testid="ha-lacp-again"
            style={LESSON_TEAL_BUTTON}
            onClick={again}
          >
            {t('Predict again', 'もう一度予想する')}
          </button>
        ) : (
          <button
            type="button"
            data-testid="ha-lacp-send"
            disabled={!ready}
            style={ready ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
            onClick={() => {
              setHashed(true);
              send(['A', 'B']);
            }}
          >
            {ready
              ? t('Hash the two flows', '2 つの通信をハッシュする')
              : held
                ? t('Wait for the new master', '新しいマスタを待っています')
                : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
        {hashShown ? (
          <LacpVerdict testId="ha-lacp-verdict" right={hashRight} why={lacpHashWhy()} />
        ) : null}
      </div>
      {hashShown ? (
        <div style={{ ...LESSON_CARD, marginTop: 8 }} data-testid="ha-lacp-fail-predict">
          <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
          <LacpQuestion
            testId="ha-lacp-guess-moved"
            question={t(
              'fa0/1 fails. Where does flow A go?',
              'fa0/1 が落ちます。通信 A はどこへ行く？',
            )}
            choices={FAIL_CHOICES.map((choice) => ({
              id: choice.id,
              label: t(choice.en, choice.ja),
            }))}
            guess={failGuess}
            answer={failAnswer}
            revealed={failed}
            marked={failShown}
            onGuess={setFailGuess}
          />
          {failed && sending ? (
            <button
              type="button"
              data-testid="ha-lacp-sending"
              disabled
              style={{ ...LESSON_TEAL_BUTTON_DISABLED, minHeight: 44 }}
            >
              {t('Sending flow A…', '通信 A を送っています…')}
            </button>
          ) : failed ? (
            <button
              type="button"
              data-testid="ha-fail-lacp"
              disabled={held}
              style={{ ...LESSON_BUTTON, minHeight: 44, ...(held ? { opacity: 0.5 } : {}) }}
              onClick={() => {
                setMemberDown(!memberDown);
                send(['A']);
              }}
            >
              {memberDown
                ? t('Restore LACP member', 'LACP のメンバを戻す')
                : t('Fail LACP member again', 'LACP のメンバをまた落とす')}
            </button>
          ) : (
            <button
              type="button"
              data-testid="ha-lacp-fail-send"
              disabled={!failReady}
              style={failReady ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED}
              onClick={() => {
                setFailed(true);
                setMemberDown(true);
                send(['A']);
              }}
            >
              {failReady
                ? t('Fail LACP member', 'LACP のメンバを落とす')
                : held
                  ? t('Wait for the new master', '新しいマスタを待っています')
                  : t('Predict first', '先に予想を選んでください')}
            </button>
          )}
          {failShown && memberDown ? (
            <LacpVerdict
              testId="ha-lacp-fail-verdict"
              right={failGuess === failAnswer}
              why={lacpFailWhy()}
            />
          ) : null}
        </div>
      ) : null}
      {hashShown && !sending
        ? LACP_FLOWS.map((flow) => {
            const member = bundle.flows.find((item) => item.id === flow.id)!.member;
            const what = `${flow.key.srcIp}:${flow.key.srcPort} → ${flow.key.dstIp}:${flow.key.dstPort}`;
            return (
              <div
                key={flow.id}
                data-testid={flow.id === 'A' ? 'lacp-member' : 'lacp-flow-b'}
                style={{ fontFamily: 'monospace', fontSize: 12, marginTop: 4 }}
              >
                {t(
                  `Flow ${flow.id} (${what}) uses ${member}`,
                  `通信 ${flow.id}（${what}）は ${member} を使う`,
                )}
              </div>
            );
          })
        : null}
    </div>
  );
}

export default function HighAvailabilityDemo() {
  return (
    <DemoShell
      title="Gateway HA And Link Aggregation"
      desc="Fail the router the hosts use as their gateway, and time how long they are cut off."
    >
      <HaLesson />
    </DemoShell>
  );
}
