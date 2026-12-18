import { useEffect, useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { virtualRouterMac } from '../../src/layers/l3-network/VrrpStateMachine';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LESSON_BUTTON, LESSON_CARD, LESSON_LABEL, LESSON_PANEL } from '../components/lessonStyles';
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
import { LACP_FLOWS, lacpBundle, type LacpBundle } from './haLacp';

const MEMBERS = haMembers();

const VRRP_GROUP = MEMBERS[0]!.config.vrid;
const VRRP_GROUP_HEX = VRRP_GROUP.toString(16).padStart(2, '0');

function topology(
  masterDown: boolean,
  r2Priority: number,
  masterId: string | undefined,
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
      // po1 is one logical link: it stays up while a member is up. Its two
      // members are drawn in the LACP card, which can show them apart.
      { id: 'po1', source: 'sw1', target: 'server' },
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
  const [r2Priority, setR2Priority] = useState<number>(R2_DEFAULT_PRIORITY);
  const elapsed = useElapsed(change);
  const masterDown = change?.kind === 'fail';
  const running = change !== null && elapsed < change.ms;
  // While a timer runs the group is in between; otherwise it is as elected.
  const master = running
    ? haMasterAfter(change, elapsed)
    : (haMaster(r2Priority, masterDown)?.nodeId ?? null);
  const currentTopology = useMemo(
    () => topology(masterDown, r2Priority, master ?? undefined),
    [masterDown, r2Priority, master],
  );
  const bundle = lacpBundle(memberDown);
  const activeMembers = bundle.members.filter((member) => member.up);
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
          canvas is drawn again so its labels and link states follow a failover. */}
      <LessonCanvas
        canvas={
          <NetlabProvider key={`${masterDown}-${master}`} topology={currentTopology}>
            <NetlabCanvas />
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
            pending={running}
          />
          <div style={LESSON_PANEL}>
            <h3 style={{ marginTop: 0 }}>
              {t('LACP port-channel', 'LACP によるリンク束ね（ポートチャネル）')}
            </h3>
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              {t(
                'LACP (IEEE 802.1AX) bundles the two links between the switch and the server, fa0/1 and fa0/2, into one logical link, po1: the diagram draws po1 as one line, and the drawing here shows its two members. The switch hashes each flow’s addresses and ports onto one member, so a flow’s packets stay in order. Flows A and B differ only in the client port and land on different members. When a member fails, LACP takes it out of po1 and the flows on it move to the member left; po1 stays up.',
                'LACP（IEEE 802.1AX）は、スイッチとサーバの間の 2 本のリンク fa0/1 と fa0/2 を、1 本の論理リンク po1 に束ねます。図では po1 を 1 本の線で描き、ここの絵で 2 本のメンバを見せます。スイッチは通信ごとにアドレスとポート番号のハッシュで 1 本のメンバを選ぶので、1 つの通信のパケットは順番が入れ替わりません。通信 A と B はクライアント側のポート番号だけが違い、別々のメンバに乗ります。メンバが落ちると、LACP はそれを po1 から外し、そのメンバの通信は残ったメンバへ移ります。po1 自体はつながったままです。',
              )}
            </div>
            <button
              type="button"
              data-testid="ha-fail-lacp"
              style={{ ...LESSON_BUTTON, minHeight: 44, margin: '8px 0' }}
              onClick={() => setMemberDown((value) => !value)}
            >
              {memberDown
                ? t('Restore LACP Member', 'LACP のメンバを戻す')
                : t('Fail LACP Member', 'LACP のメンバを落とす')}
            </button>
            <div data-testid="member-count">
              {activeMembers.length}
              {t(
                activeMembers.length === 1 ? ' active member' : ' active members',
                ' 本のメンバが稼働中',
              )}
            </div>
            <LacpBundleDrawing bundle={bundle} />
            {LACP_FLOWS.map((flow) => {
              const member = bundle.flows.find((item) => item.id === flow.id)!.member;
              const what = `${flow.key.srcIp}:${flow.key.srcPort} → ${flow.key.dstIp}:${flow.key.dstPort}`;
              return (
                <div
                  key={flow.id}
                  data-testid={flow.id === 'A' ? 'lacp-member' : 'lacp-flow-b'}
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                >
                  {t(
                    `Flow ${flow.id} (${what}) uses ${member}`,
                    `通信 ${flow.id}（${what}）は ${member} を使う`,
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

/** The bundle's two members side by side, the flows on each, and a failed member. */
function LacpBundleDrawing({ bundle }: { bundle: LacpBundle }) {
  const t = useT();
  const rows = [52, 104];
  return (
    <svg
      data-testid="ha-bundle"
      role="img"
      aria-label={t(
        bundle.members
          .map(
            (member) =>
              `${member.id} ${member.up ? 'up' : 'down'}: ${
                bundle.flows
                  .filter((flow) => flow.member === member.id)
                  .map((flow) => `flow ${flow.id}`)
                  .join(', ') || 'no flow'
              }`,
          )
          .join('; '),
        bundle.members
          .map(
            (member) =>
              `${member.id} ${member.up ? '稼働' : '停止'}：${
                bundle.flows
                  .filter((flow) => flow.member === member.id)
                  .map((flow) => `通信 ${flow.id}`)
                  .join('、') || '通信なし'
              }`,
          )
          .join('。'),
      )}
      viewBox="0 0 320 150"
      style={{ width: '100%', maxWidth: 420, display: 'block', margin: '4px 0 8px' }}
    >
      <rect
        x="4"
        y="22"
        width="92"
        height="114"
        rx="8"
        fill="var(--netlab-bg-surface)"
        stroke="var(--netlab-accent-blue, var(--netlab-border-strong))"
        strokeWidth="2"
      />
      <text x="50" y="16" textAnchor="middle" fontSize="12" fill="var(--netlab-text-primary)">
        Access pair
      </text>
      <rect
        x="224"
        y="22"
        width="92"
        height="114"
        rx="8"
        fill="var(--netlab-bg-surface)"
        stroke="var(--netlab-accent-purple, var(--netlab-border-strong))"
        strokeWidth="2"
      />
      <text x="270" y="16" textAnchor="middle" fontSize="12" fill="var(--netlab-text-primary)">
        Server
      </text>
      <text
        x="160"
        y="16"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fill="var(--netlab-text-primary)"
      >
        po1
      </text>
      {bundle.members.map((member, index) => {
        const y = rows[index]!;
        const flows = bundle.flows.filter((flow) => flow.member === member.id);
        const colour = member.up ? 'var(--netlab-accent-green)' : 'var(--netlab-accent-red)';
        return (
          <g
            key={member.id}
            data-testid={`ha-member-${member.id.replace('/', '-')}`}
            data-state={member.up ? 'up' : 'down'}
            data-flows={flows.map((flow) => flow.id).join(' ')}
          >
            <text
              x="50"
              y={y + 4}
              textAnchor="middle"
              fontSize="12"
              fontFamily="monospace"
              fill="var(--netlab-text-primary)"
            >
              {member.id}
            </text>
            <line
              x1="96"
              y1={y}
              x2="224"
              y2={y}
              stroke={colour}
              strokeWidth="3"
              strokeDasharray={member.up ? undefined : '6 5'}
            />
            {member.up ? (
              flows.length > 0 ? (
                <text
                  x="160"
                  y={y - 7}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill="var(--netlab-text-primary)"
                >
                  {`◀ ${flows.map((flow) => flow.id).join(' ')}`}
                </text>
              ) : null
            ) : (
              <text
                x="160"
                y={y - 7}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill={colour}
              >
                {t('✕ down', '✕ 停止')}
              </text>
            )}
          </g>
        );
      })}
    </svg>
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
