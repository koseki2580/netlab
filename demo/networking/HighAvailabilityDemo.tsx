import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { PortChannel } from '../../src/layers/l2-datalink/PortChannel';
import { virtualRouterMac } from '../../src/layers/l3-network/VrrpStateMachine';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LESSON_BUTTON, LESSON_PANEL } from '../components/lessonStyles';
import {
  R2_DEFAULT_PRIORITY,
  R2_PRIORITY_RANGE,
  haChallenges,
  haMaster,
  haMembers,
} from './haChallenges';

const MEMBERS = haMembers();

const VRRP_GROUP = MEMBERS[0]!.config.vrid;
const VRRP_GROUP_HEX = VRRP_GROUP.toString(16).padStart(2, '0');

function topology(
  masterDown: boolean,
  memberDown: boolean,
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
      { id: 'po1-a', source: 'sw1', target: 'server', data: { state: memberDown ? 'down' : 'up' } },
      { id: 'po1-b', source: 'sw1', target: 'server' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

// Rendered inside DemoShell so it reads the learner's language; the page
// component itself sits outside the shell's locale provider.
function HaControls({
  masterDown,
  memberDown,
  onToggleMaster,
  onToggleMember,
  masterNodeId,
  activeMemberCount,
  selectedMemberPortId,
  r2Priority,
  onR2Priority,
}: {
  readonly masterDown: boolean;
  readonly memberDown: boolean;
  readonly onToggleMaster: () => void;
  readonly onToggleMember: () => void;
  readonly masterNodeId: string | undefined;
  readonly activeMemberCount: number;
  readonly selectedMemberPortId: string;
  readonly r2Priority: number;
  readonly onR2Priority: (priority: number) => void;
}) {
  const t = useT();

  return (
    <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div data-testid="lesson-brief" style={{ ...LESSON_PANEL, fontSize: 12, lineHeight: 1.7 }}>
        <strong>
          {t('How the gateway survives a failure', 'ゲートウェイが障害を乗り越えるしくみ')}
        </strong>
        <div>
          {t(
            `VRRP: R1 (10.10.0.2, priority ${MEMBERS[0]!.config.priority}) and R2 (10.10.0.3, priority ${r2Priority}) form VRRP group 10 and share one virtual gateway, 10.10.0.1, with the virtual MAC below. Hosts only ever use 10.10.0.1. The higher priority is master and answers for it; when R1 fails, R2 stops hearing its advertisements and takes over the same IP and MAC, so no host has to change anything. When R1 returns, its higher priority takes the gateway back (preemption, on by default).`,
            `VRRP：R1（10.10.0.2、優先度 ${MEMBERS[0]!.config.priority}）と R2（10.10.0.3、優先度 ${r2Priority}）は VRRP グループ 10 を組み、1 つの仮想ゲートウェイ 10.10.0.1 と下の仮想 MAC を共有します。ホストが使うのは常に 10.10.0.1 だけです。優先度の高い方がマスタとして応答し、R1 が落ちると R2 は R1 からの広告が届かなくなったことで気づき、同じ IP と MAC を引き継ぎます。ホスト側は何も変えずに済みます。R1 が戻ると、優先度の高い R1 がゲートウェイを取り戻します（プリエンプション。既定で有効）。`,
          )}
        </div>
        <div>
          {t(
            'LACP: two links between the switch and the server are bundled into one logical link, po1. Each flow is hashed onto one member so its packets stay in order; if a member fails, its flows move to the ones left, and the bundle stays up.',
            'LACP：スイッチとサーバの間の 2 本のリンクを、1 本の論理リンク po1 に束ねます。1 つの通信はハッシュで 1 本のメンバに割り当てられるので、順番が入れ替わりません。メンバが 1 本落ちると、その通信は残ったメンバへ移り、束ねたリンクは動き続けます。',
          )}
        </div>
      </div>
      <button
        type="button"
        data-testid="ha-fail-gateway"
        style={LESSON_BUTTON}
        onClick={onToggleMaster}
      >
        {masterDown
          ? t('Restore R1 Gateway', 'R1 のゲートウェイを戻す')
          : t('Fail R1 Gateway', 'R1 のゲートウェイを落とす')}
      </button>
      <button
        type="button"
        data-testid="ha-fail-lacp"
        style={LESSON_BUTTON}
        onClick={onToggleMember}
      >
        {memberDown
          ? t('Restore LACP Member', 'LACP のメンバを戻す')
          : t('Fail LACP Member', 'LACP のメンバを落とす')}
      </button>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {t('R2 priority', 'R2 の優先度')}
        <input
          type="range"
          min={R2_PRIORITY_RANGE.min}
          max={R2_PRIORITY_RANGE.max}
          value={r2Priority}
          data-testid="ha-r2-priority"
          onChange={(event) => onR2Priority(Number(event.target.value))}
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
          {masterNodeId?.toUpperCase() ?? t('none', 'なし')}
        </div>
        <div data-testid="virtual-mac">
          {t('Virtual MAC: ', '仮想 MAC: ')}
          {virtualRouterMac(MEMBERS[0]!.config)}
        </div>
        <div data-testid="virtual-mac-note" style={{ marginTop: 6, fontSize: 12, lineHeight: 1.7 }}>
          {t(
            `A VRRP virtual MAC is 00:00:5e:00:01 followed by the group number in hexadecimal. This is VRRP group ${VRRP_GROUP}, and group ${VRRP_GROUP} is ${VRRP_GROUP_HEX} in hexadecimal.`,
            `VRRP の仮想 MAC は、00:00:5e:00:01 の後ろにグループ番号を 16 進数で付けたものです。ここは VRRP グループ ${VRRP_GROUP} で、16 進数ではグループ ${VRRP_GROUP} は ${VRRP_GROUP_HEX} です。`,
          )}
        </div>
      </div>
      <div style={LESSON_PANEL}>
        <h3 style={{ marginTop: 0 }}>
          {t('LACP port-channel', 'LACP によるリンク束ね（ポートチャネル）')}
        </h3>
        <div data-testid="member-count">
          {activeMemberCount}
          {t(' active member', ' 本のメンバが稼働中')}
        </div>
        <div data-testid="lacp-member">
          {t('Selected member: ', '選ばれたメンバ: ')}
          {selectedMemberPortId}
        </div>
      </div>
    </aside>
  );
}

export default function HighAvailabilityDemo() {
  const [masterDown, setMasterDown] = useState(false);
  const [memberDown, setMemberDown] = useState(false);
  const [r2Priority, setR2Priority] = useState(R2_DEFAULT_PRIORITY);
  const master = haMaster(r2Priority, masterDown);
  const currentTopology = useMemo(
    () => topology(masterDown, memberDown, r2Priority, master?.nodeId),
    [masterDown, memberDown, r2Priority, master?.nodeId],
  );
  const activeMembers = memberDown ? ['fa0/2'] : ['fa0/1', 'fa0/2'];
  const channel = new PortChannel({ id: 'po1', activeMemberPortIds: activeMembers });
  const selectedMember = channel.selectMember({
    srcIp: '10.10.0.20',
    dstIp: '10.10.0.1',
    protocol: 6,
    srcPort: 443,
    dstPort: 51514,
  });

  return (
    <DemoShell
      title="Gateway HA And Link Aggregation"
      desc="Fail a first-hop gateway and a LACP member while keeping the virtual gateway and port-channel deterministic."
    >
      {/* The provider reads its topology once; keyed by the failure state, the
          canvas is drawn again so its labels and link states follow a failover. */}
      <NetlabProvider
        key={`${masterDown}-${memberDown}-${master?.nodeId}`}
        topology={currentTopology}
      >
        <div
          data-lesson-grid=""
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 360px',
            gap: 16,
            minHeight: 620,
          }}
        >
          <section style={{ minHeight: 560, border: '1px solid var(--netlab-border-subtle)' }}>
            <NetlabCanvas style={{ height: 560 }} />
          </section>
          <HaControls
            masterDown={masterDown}
            memberDown={memberDown}
            onToggleMaster={() => setMasterDown((value) => !value)}
            onToggleMember={() => setMemberDown((value) => !value)}
            masterNodeId={master?.nodeId}
            activeMemberCount={activeMembers.length}
            selectedMemberPortId={selectedMember.memberPortId}
            r2Priority={r2Priority}
            onR2Priority={setR2Priority}
          />
        </div>
      </NetlabProvider>
      {/* Outside the provider, which is drawn again when the master changes. */}
      <LessonChallenges
        lessonId="ha"
        challenges={haChallenges({ r2Priority, r1Down: masterDown })}
      />
    </DemoShell>
  );
}
