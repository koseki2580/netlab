import { useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { RouterInterface } from '../../src/types/routing';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetlabNode, NetworkTopology } from '../../src/types/topology';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonSplit, LessonStepBar } from '../components/LessonPanel';
import { LESSON_CARD, LESSON_LABEL } from '../components/lessonStyles';
import {
  GRE_KEYS,
  GRE_START_KEY,
  GRE_TARGET,
  greChallenges,
  greLessonActions,
  greWhy,
  readGreRun,
} from './greLesson';
import { LessonText, PacketBytes, PredictAndSend } from './PredictAndSend';

const iface = (
  id: string,
  ipAddress: string,
  prefixLength: number,
  macAddress: string,
  extra: Partial<RouterInterface> = {},
): RouterInterface => ({ id, name: id, ipAddress, prefixLength, macAddress, ...extra });

const host = (id: string, label: string, ip: string, x: number, y: number): NetlabNode => ({
  id,
  type: 'client',
  position: { x, y },
  data: { label, role: 'client', layerId: 'l7', ip },
});

const router = (
  id: string,
  label: string,
  x: number,
  interfaces: RouterInterface[],
  staticRoutes: { destination: string; nextHop: string; metric: number }[],
): NetlabNode => ({
  id,
  type: 'router',
  position: { x, y: 250 },
  data: { label, role: 'router', layerId: 'l3', interfaces, staticRoutes },
});

/** Host A — Site A CE — Underlay — Site B CE — Host B, with a GRE tunnel between the CEs. */
export function greTopology(
  siteBKey: number = GRE_START_KEY,
  siteAKey: number = GRE_START_KEY,
): NetworkTopology {
  return {
    nodes: [
      host('host-a', 'Host A', '10.0.0.10', 170, 110),
      router(
        'r1',
        'Site A CE',
        170,
        [
          iface('r1-lan', '10.0.0.1', 24, '02:00:00:00:10:02'),
          iface('r1-up', '198.51.100.1', 30, '02:00:00:00:10:03'),
          iface('tun0', '172.16.0.1', 30, '02:00:00:00:10:01', {
            greTunnel: {
              sourceIp: '198.51.100.1',
              destinationIp: '198.51.100.6',
              key: siteAKey,
            },
          }),
        ],
        [
          { destination: '10.0.0.0/24', nextHop: 'direct', metric: 0 },
          { destination: '198.51.100.0/30', nextHop: 'direct', metric: 0 },
          { destination: '172.16.0.0/30', nextHop: 'direct', metric: 0 },
          { destination: '198.51.100.4/30', nextHop: '198.51.100.2', metric: 10 },
          { destination: '10.0.1.0/24', nextHop: '172.16.0.2', metric: 10 },
        ],
      ),
      router(
        'internet',
        'Underlay',
        400,
        [
          iface('net-1', '198.51.100.2', 30, '02:00:00:00:30:01'),
          iface('net-2', '198.51.100.5', 30, '02:00:00:00:30:02'),
        ],
        [
          { destination: '198.51.100.0/30', nextHop: 'direct', metric: 0 },
          { destination: '198.51.100.4/30', nextHop: 'direct', metric: 0 },
        ],
      ),
      router(
        'r2',
        'Site B CE',
        630,
        [
          iface('r2-up', '198.51.100.6', 30, '02:00:00:00:20:02'),
          iface('r2-lan', '10.0.1.1', 24, '02:00:00:00:20:03'),
          iface('tun0', '172.16.0.2', 30, '02:00:00:00:20:01', {
            greTunnel: {
              sourceIp: '198.51.100.6',
              destinationIp: '198.51.100.1',
              key: siteBKey,
            },
          }),
        ],
        [
          { destination: '10.0.1.0/24', nextHop: 'direct', metric: 0 },
          { destination: '198.51.100.4/30', nextHop: 'direct', metric: 0 },
          { destination: '172.16.0.0/30', nextHop: 'direct', metric: 0 },
          { destination: '198.51.100.0/30', nextHop: '198.51.100.5', metric: 10 },
          { destination: '10.0.0.0/24', nextHop: '172.16.0.1', metric: 10 },
        ],
      ),
      host('host-b', 'Host B', '10.0.1.10', 630, 110),
    ],
    edges: [
      { id: 'a-r1', source: 'host-a', target: 'r1', targetHandle: 'r1-lan' },
      {
        id: 'r1-underlay',
        source: 'r1',
        target: 'internet',
        sourceHandle: 'r1-up',
        targetHandle: 'net-1',
      },
      {
        id: 'underlay-r2',
        source: 'internet',
        target: 'r2',
        sourceHandle: 'net-2',
        targetHandle: 'r2-up',
      },
      { id: 'r2-b', source: 'r2', target: 'host-b', sourceHandle: 'r2-lan' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

export default function GreDemo() {
  const [siteAKey, setSiteAKey] = useState<number>(GRE_START_KEY);
  const [siteBKey, setSiteBKey] = useState<number>(GRE_START_KEY);
  return (
    <DemoShell
      title="GRE Tunnel"
      desc="Send a ping between two sites across a network that knows neither of them."
    >
      <NetlabProvider key={`${siteAKey}-${siteBKey}`} topology={greTopology(siteBKey, siteAKey)}>
        <SimulationProvider>
          <GreDemoInner
            siteAKey={siteAKey}
            siteBKey={siteBKey}
            onSiteAKey={setSiteAKey}
            onSiteBKey={setSiteBKey}
          />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}

/** One end's key. Each choice builds the network again, with nothing sent on it yet. */
function KeyChoice({
  testId,
  label,
  value,
  onChange,
  disabled,
}: {
  testId: string;
  label: string;
  value: number;
  onChange: (key: number) => void;
  disabled: boolean;
}) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
      {label}
      <select
        data-testid={testId}
        value={value}
        disabled={disabled}
        style={{ minHeight: 44, minWidth: 72, fontSize: 13 }}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {GRE_KEYS.map((key) => (
          <option key={key} value={key}>
            {key}
          </option>
        ))}
      </select>
    </label>
  );
}

function GreDemoInner({
  siteAKey,
  siteBKey,
  onSiteAKey,
  onSiteBKey,
}: {
  siteAKey: number;
  siteBKey: number;
  onSiteAKey: (key: number) => void;
  onSiteBKey: (key: number) => void;
}) {
  const t = useT();
  const { engine } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [trace, setTrace] = useState<PacketTrace | null>(null);
  const run = readGreRun(trace, siteBKey);
  const sending = run !== null && inFlight;
  const revealed = run !== null && !inFlight;
  const send = async () => setTrace(await greLessonActions(engine).send());
  const stepOf = (nodeId: string, protocol: string) =>
    trace?.hops.find(
      (hop) => hop.nodeId === nodeId && hop.event === 'forward' && hop.protocol === protocol,
    )?.step;

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
      <LessonStepBar step={false} />
      <LessonPanel
        defaultWidth={460}
        maxWidth={720}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 12 }}
        >
          <LessonText testId="lesson-brief">
            <strong>
              {t(
                'Two sites, and a network between them that knows neither',
                '2 つの拠点と、どちらも知らない途中のネットワーク',
              )}
            </strong>
            <div>
              {t(
                'Host A (10.0.0.0/24) wants to reach Host B (10.0.1.0/24). The Underlay router between the sites has routes for 198.51.100.0/30 and 198.51.100.4/30 only. GRE (RFC 2784) puts the whole packet inside another IPv4 packet: Site A’s router adds a GRE header and a new outer IP header, and Site B’s router takes them off.',
                'Host A（10.0.0.0/24）から Host B（10.0.1.0/24）へ送ります。拠点の間にある Underlay ルータが持つ経路は、198.51.100.0/30 と 198.51.100.4/30 だけです。GRE（RFC 2784）は、パケットを丸ごと別の IPv4 パケットの中に入れます。Site A のルータが GRE ヘッダと新しい外側の IP ヘッダを付け、Site B のルータがそれを外します。',
              )}
            </div>
            <table
              style={{ borderCollapse: 'collapse', marginTop: 6, width: '100%' }}
              data-testid="gre-addresses"
            >
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                  <th style={CELL} />
                  <th style={CELL}>{t('To the underlay', 'アンダーレイ側')}</th>
                  <th style={CELL}>{t('Tunnel', 'トンネル')}</th>
                </tr>
              </thead>
              <tbody style={{ fontFamily: 'monospace' }}>
                <tr>
                  <td style={CELL}>Site A CE</td>
                  <td style={CELL}>198.51.100.1</td>
                  <td style={CELL}>172.16.0.1</td>
                </tr>
                <tr>
                  <td style={CELL}>Site B CE</td>
                  <td style={CELL}>198.51.100.6</td>
                  <td style={CELL}>172.16.0.2</td>
                </tr>
              </tbody>
            </table>
            <div style={{ marginTop: 6 }}>
              {t(
                'The GRE header can carry a key (RFC 2890), a number each end is set to. The sender writes its own.',
                'GRE ヘッダにはキー（RFC 2890）という番号を入れられます。番号は両端にそれぞれ設定し、送る側は自分の番号を書きます。',
              )}
            </div>
          </LessonText>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
            <KeyChoice
              testId="gre-key-a"
              label={t('Site A’s key', 'Site A のキー')}
              value={siteAKey}
              onChange={onSiteAKey}
              disabled={sending}
            />
            <KeyChoice
              testId="gre-key-b"
              label={t('Site B’s key', 'Site B のキー')}
              value={siteBKey}
              onChange={onSiteBKey}
              disabled={sending}
            />
          </div>
          <PredictAndSend
            prefix="gre"
            questions={[
              {
                id: 'read',
                question: {
                  en: 'Host A pings Host B. Which destination address does the Underlay router read?',
                  ja: 'Host A が Host B に ping します。Underlay ルータが読む宛先アドレスは？',
                },
                options: [
                  {
                    id: 'inner',
                    label: { en: `${GRE_TARGET} (Host B)`, ja: `${GRE_TARGET}（Host B）` },
                  },
                  {
                    id: 'tunnel',
                    label: {
                      en: '172.16.0.2 (the far end’s tunnel address)',
                      ja: '172.16.0.2（反対側のトンネルのアドレス）',
                    },
                  },
                  {
                    id: 'outer',
                    label: {
                      en: '198.51.100.6 (the far end’s underlay address)',
                      ja: '198.51.100.6（反対側のアンダーレイのアドレス）',
                    },
                  },
                ],
                answer: run?.read,
              },
              {
                id: 'end',
                question: {
                  en: `With key ${siteAKey} at Site A and ${siteBKey} at Site B, where does the ping end?`,
                  ja: `Site A のキーが ${siteAKey}、Site B のキーが ${siteBKey} のとき、ping はどこまで行く？`,
                },
                options: [
                  {
                    id: 'underlay',
                    label: {
                      en: 'At Underlay: it has no route to 10.0.1.0/24',
                      ja: 'Underlay で止まる。10.0.1.0/24 への経路がない',
                    },
                  },
                  {
                    id: 'site-b',
                    label: {
                      en: 'At Site B’s router, which drops it',
                      ja: 'Site B のルータで捨てられる',
                    },
                  },
                  {
                    id: 'host-b',
                    label: { en: 'Host B gets it', ja: 'Host B に届く' },
                  },
                ],
                answer: run?.end,
              },
            ]}
            sendLabel={{ en: 'Send the ping', ja: 'ping を送る' }}
            onSend={() => void send()}
            onAgain={() => {
              engine.clear();
              setTrace(null);
            }}
            revealed={revealed}
            sending={sending}
            why={run ? greWhy(run) : undefined}
          />
          {run && revealed ? (
            <>
              <div style={LESSON_CARD}>
                <div style={LESSON_LABEL}>
                  {t(
                    'On the underlay, from the outside in',
                    'アンダーレイ上のパケット（外側から順に）',
                  )}
                </div>
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
                  <li data-testid="gre-outer">
                    {t('Outer IP', '外側の IP')} {run.outerSrc} → {run.outerDst},{' '}
                    {t('protocol 47 (GRE)', 'プロトコル 47（GRE）')}
                  </li>
                  <li data-testid="gre-shim">
                    {t('GRE, key', 'GRE、キー')} {run.key}
                  </li>
                  <li data-testid="gre-inner">
                    {t('Inner IP', '内側の IP')} {run.innerSrc} → {run.innerDst}
                  </li>
                </ol>
              </div>
              <PacketBytes
                testId="gre-hex"
                places={[
                  {
                    id: 'before',
                    label: { en: 'Leaving Host A', ja: 'Host A を出たとき' },
                    step: stepOf('host-a', 'ICMP'),
                  },
                  {
                    id: 'tunnel',
                    label: { en: 'In the underlay', ja: 'アンダーレイの中' },
                    step: stepOf('internet', 'GRE'),
                  },
                ]}
              />
            </>
          ) : null}
          {/* From the start; reached only by the ping on this network. */}
          <LessonChallenges
            lessonId="gre"
            challenges={greChallenges(trace, siteBKey)}
            pending={inFlight}
          />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

const CELL = { padding: '2px 10px 2px 0', fontWeight: 400 } as const;
