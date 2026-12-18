import { useT } from '../localeContext';
import DemoShell from '../DemoShell';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { LegendPanel } from '../../src/components/LegendPanel';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { DropEventOverlay } from '../../src/components/simulation/DropEventOverlay';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { SimulationControls } from '../../src/components/simulation/SimulationControls';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import { useViewport } from '../../src/utils/useViewport';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  ACL_CONNECTIONS,
  aclChallenges,
  aclLessonActions,
  aclObservation,
} from '../networking/aclChallenges';

export const ACL_DEMO_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 60, y: 200 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.1.10' },
    },
    {
      id: 'switch-lan',
      type: 'switch',
      position: { x: 240, y: 200 },
      data: {
        label: 'SW-LAN',
        role: 'switch',
        layerId: 'l2',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:20:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:20:00:01' },
        ],
      },
    },
    {
      id: 'router-fw',
      type: 'router',
      position: { x: 460, y: 200 },
      data: {
        label: 'R-FW',
        role: 'router',
        layerId: 'l3',
        statefulFirewall: true,
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.1.1',
            prefixLength: 24,
            macAddress: '00:00:00:11:00:00',
            inboundAcl: [
              {
                id: 'allow-http',
                priority: 10,
                action: 'permit',
                protocol: 'tcp',
                srcIp: '10.0.1.0/24',
                dstPort: 80,
                description: 'Allow LAN HTTP',
              },
              {
                id: 'allow-https',
                priority: 20,
                action: 'permit',
                protocol: 'tcp',
                srcIp: '10.0.1.0/24',
                dstPort: 443,
                description: 'Allow LAN HTTPS',
              },
            ],
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:11:00:01',
            // One rule that refuses everything: an empty list would filter nothing.
            inboundAcl: [
              {
                id: 'deny-all',
                priority: 100,
                action: 'deny',
                protocol: 'any',
                description: 'Deny everything from the Internet',
              },
            ],
          },
        ],
        staticRoutes: [
          { destination: '10.0.1.0/24', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
        ],
      },
    },
    {
      id: 'switch-wan',
      type: 'switch',
      position: { x: 680, y: 200 },
      data: {
        label: 'SW-WAN',
        role: 'switch',
        layerId: 'l2',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:21:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:21:00:01' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 900, y: 200 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.50' },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'switch-lan' },
    { id: 'e2', source: 'switch-lan', target: 'router-fw' },
    { id: 'e3', source: 'router-fw', target: 'switch-wan' },
    { id: 'e4', source: 'switch-wan', target: 'server-1' },
  ],
  areas: [],
  routeTables: new Map(),
};

function ActionButton({
  label,
  onClick,
  testId,
}: {
  label: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      {...(testId !== undefined ? { 'data-testid': testId } : {})}
      onClick={onClick}
      style={{
        background: 'var(--netlab-bg-panel)',
        border: '1px solid var(--netlab-border-subtle)',
        borderRadius: 8,
        color: 'var(--netlab-text-primary)',
        cursor: 'pointer',
        fontFamily: 'monospace',
        fontSize: 12,
        padding: '8px 10px',
        textAlign: 'left',
      }}
    >
      {label}
    </button>
  );
}

function AclDemoInner() {
  const t = useT();
  const { sendPacket, state } = useSimulation();
  const { topology } = useNetlabContext();
  const { isNarrow } = useViewport();
  // The same sends the challenge tests make.
  const actions = aclLessonActions(sendPacket);

  return (
    <LessonSplit>
      <LessonCanvas
        canvas={
          <>
            <NetlabCanvas>
              <DropEventOverlay />
            </NetlabCanvas>
            {/* A narrow canvas has its zoom buttons where the legend sits. */}
            <LegendPanel {...(isNarrow ? { style: { right: 'auto', left: 12 } } : {})} />
          </>
        }
      />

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
          <div
            data-testid="lesson-brief"
            style={{
              background: 'var(--netlab-bg-panel)',
              border: '1px solid var(--netlab-border-subtle)',
              borderRadius: 8,
              padding: '10px 12px',
              fontSize: 12,
              lineHeight: 1.7,
              color: 'var(--netlab-text-primary)',
            }}
          >
            <strong>{t('How this firewall decides', 'このファイアウォールの決め方')}</strong>
            <div>
              {t(
                'R-FW checks packets coming in on each interface against that interface’s rules, top to bottom, and the first rule that matches decides. A packet that matches none is denied by the default policy.',
                'R-FW は、各インタフェースに入ってくるパケットを、そのインタフェースのルールと上から順に照らし合わせ、最初に一致したルールで決めます。どのルールにも一致しなければ、既定のポリシーで拒否します。',
              )}
            </div>
            <ol data-testid="acl-rules" style={{ margin: '6px 0', paddingLeft: 20 }}>
              <li>
                {t(
                  'LAN side (eth0) in: TCP to port 80 — permit',
                  'LAN 側（eth0）の入口：TCP のポート 80 あて — 許可',
                )}
              </li>
              <li>
                {t(
                  'LAN side (eth0) in: TCP to port 443 — permit',
                  'LAN 側（eth0）の入口：TCP のポート 443 あて — 許可',
                )}
              </li>
              <li>
                {t('Anything else — deny (default policy)', 'それ以外 — 拒否（既定のポリシー）')}
              </li>
              <li>
                {t(
                  'Internet side (eth1) in: everything — deny',
                  'インターネット側（eth1）の入口：すべて — 拒否',
                )}
              </li>
            </ol>
            <div>
              {t(
                'The firewall is stateful: besides its rules, it keeps a table of the connections that pass through it (the connection table). Use the buttons below — each sends at once.',
                'このファイアウォールは状態を追跡します。ルールのほかに、通った接続を記録する表（接続表）を持っています。下のボタンで送ってください（押すとすぐ送られます）。',
              )}
            </div>
          </div>
          {/* Each button names what it sends, not what the firewall will do
              with it: that is for the learner to predict and see. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <ActionButton
              testId="acl-send-http"
              label={t(
                `Client:${ACL_CONNECTIONS.http.clientPort} → Server: HTTP (port ${ACL_CONNECTIONS.http.serverPort})`,
                `Client:${ACL_CONNECTIONS.http.clientPort} → Server：HTTP（ポート ${ACL_CONNECTIONS.http.serverPort}）`,
              )}
              onClick={() => void actions.sendHttp()}
            />
            <ActionButton
              testId="acl-send-ssh"
              label={t(
                `Client:${ACL_CONNECTIONS.ssh.clientPort} → Server: SSH (port ${ACL_CONNECTIONS.ssh.serverPort})`,
                `Client:${ACL_CONNECTIONS.ssh.clientPort} → Server：SSH（ポート ${ACL_CONNECTIONS.ssh.serverPort}）`,
              )}
              onClick={() => void actions.sendSsh()}
            />
            {(['http', 'ssh'] as const).map((connection) => {
              const { clientPort, serverPort } = ACL_CONNECTIONS[connection];
              return (
                <ActionButton
                  key={connection}
                  testId={`acl-send-return-${clientPort}`}
                  label={t(
                    `Server:${serverPort} → Client:${clientPort}: SYN-ACK`,
                    `Server:${serverPort} → Client:${clientPort}：SYN-ACK`,
                  )}
                  onClick={() => void actions.sendReturn(connection)}
                />
              );
            })}
          </div>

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
            <PacketTimeline holdUnreached />
          </div>

          {/* Shown from the start: the goals are there to plan the sends by. */}
          <LessonChallenges
            lessonId="acl"
            challenges={aclChallenges(aclObservation(state, topology))}
          />

          <div style={{ flex: 2, minHeight: 0 }}>
            <HopInspector holdUnreached />
          </div>

          {/* No generic send: it started a flow the tracker had never seen, so a
              learner who used it saw the return dropped. */}
          <SimulationControls showSend={false} />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function AclDemo() {
  return (
    <DemoShell
      title="ACL / Firewall Demo"
      desc="Inspect permit, default-deny, and stateful return-traffic behavior on a router firewall."
    >
      <NetlabProvider topology={ACL_DEMO_TOPOLOGY}>
        <SimulationProvider>
          <AclDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
