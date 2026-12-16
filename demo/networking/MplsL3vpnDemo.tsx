import { useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { convergeLdp } from '../../src/layers/l3-network/tunneling/MplsLdp';
import { installVpnv4Route } from '../../src/layers/l3-network/tunneling/MplsVrf';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { RouterInterface } from '../../src/types/routing';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetlabNode, NetworkTopology } from '../../src/types/topology';
import type { MplsTables, VrfConfig } from '../../src/types/tunneling';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_BUTTON, LESSON_CARD, LESSON_LABEL } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonSplit, LessonStepBar } from '../components/LessonPanel';
import { useNetlabContext } from '../../src/components/NetlabContext';
import {
  MPLS_ROUTERS,
  mplsL3vpnChallenges,
  mplsLessonActions,
  mplsObservation,
  type MplsRouter,
} from './mplsL3vpnChallenges';
import { LessonText, PacketBytes, PredictAndSend } from './PredictAndSend';
import { mplsQuestion, mplsWhy, readMplsRun } from './tunnelVerdicts';

const blue: VrfConfig = {
  name: 'blue',
  rd: { type: 0, value: '65000:10' },
  importRts: [{ type: 0x0002, value: '65000:10' }],
  exportRts: [{ type: 0x0002, value: '65000:10' }],
  attachedInterfaces: ['ce'],
};

interface Route {
  destination: string;
  nextHop: string;
  metric: number;
}
const direct = (destination: string): Route => ({ destination, nextHop: 'direct', metric: 0 });
const via = (destination: string, nextHop: string): Route => ({ destination, nextHop, metric: 10 });
const iface = (
  id: string,
  ipAddress: string,
  prefixLength: number,
  macAddress: string,
): RouterInterface => ({
  id,
  name: id,
  ipAddress,
  prefixLength,
  macAddress,
});

/** The PEs' loopbacks: LDP's FECs, and the next hops BGP gives the VPN routes (RFC 4364 §5–6). */
const PE1_LOOPBACK = '192.0.2.1';
const PE2_LOOPBACK = '192.0.2.2';
const toCe2 = convergeLdp({
  routers: ['pe1', 'p1', 'pe2'],
  fec: `${PE2_LOOPBACK}/32`,
  baseLabel: 16000,
});
const toCe1 = convergeLdp({
  routers: ['pe2', 'p1', 'pe1'],
  fec: `${PE1_LOOPBACK}/32`,
  baseLabel: 16010,
});
const labelIn = (ldp: typeof toCe2, routerId: string) =>
  ldp.mappings.find((mapping) => mapping.routerId === routerId)?.label ?? 0;
const VPN_TO_CE2 = 24010;
const VPN_TO_CE1 = 24020;

/**
 * CE1 — PE1 — P — PE2 — CE2. The transport labels come from LDP, for the far PE's
 * loopback, and the VPN routes and their labels from BGP,
 * both worked out here (not signalled on the wire); the engine then pushes, swaps
 * and pops them (REQ-334). P has no route to either customer: it forwards by label.
 * `cleared` is the router whose label table (LFIB) the learner emptied, if any.
 */
export function mplsTopology(php: boolean, cleared: MplsRouter | null = null): NetworkTopology {
  const pop = (ldp: typeof toCe2, egress: string, nextHop: string) =>
    php
      ? { inLabel: labelIn(ldp, 'p1'), action: 'pop' as const, nextHop }
      : {
          inLabel: labelIn(ldp, 'p1'),
          action: 'swap' as const,
          outLabel: labelIn(ldp, egress),
          nextHop,
        };
  const router = (
    id: string,
    label: string,
    x: number,
    interfaces: RouterInterface[],
    staticRoutes: Route[],
    mpls: MplsTables,
  ): NetlabNode => ({
    id,
    type: 'router',
    position: { x, y: 250 },
    data: {
      label,
      role: 'router',
      layerId: 'l3',
      interfaces,
      staticRoutes,
      mpls,
      ...(id === cleared ? { mpls: { ...mpls, lfib: [] } } : {}),
      ...(id.startsWith('pe') ? { vrfs: [blue] } : {}),
    },
  });
  return {
    nodes: [
      {
        id: 'ce1',
        type: 'client',
        position: { x: 250, y: 100 },
        data: { label: 'CE1', role: 'client', layerId: 'l7', ip: '10.0.1.10' },
      },
      router(
        'pe1',
        'PE1',
        250,
        [
          iface('pe1-c', '10.0.1.1', 24, '02:00:00:00:01:01'),
          iface('pe1-p', '10.255.12.1', 30, '02:00:00:00:01:02'),
          iface('pe1-lo', PE1_LOOPBACK, 32, '02:00:00:00:01:03'),
        ],
        [direct('10.0.1.0/24'), direct('10.255.12.0/30'), via('10.255.23.0/30', '10.255.12.2')],
        {
          ftn: [
            { prefix: `${PE2_LOOPBACK}/32`, push: [labelIn(toCe2, 'p1')], nextHop: '10.255.12.2' },
          ],
          vpn: [{ prefix: '10.0.2.0/24', label: VPN_TO_CE2, egress: PE2_LOOPBACK }],
          lfib: [
            { inLabel: labelIn(toCe1, 'pe1'), action: 'pop' },
            { inLabel: VPN_TO_CE1, action: 'pop' },
          ],
        },
      ),
      router(
        'p1',
        'P',
        450,
        [
          iface('p-1', '10.255.12.2', 30, '02:00:00:00:09:01'),
          iface('p-2', '10.255.23.1', 30, '02:00:00:00:09:02'),
        ],
        [direct('10.255.12.0/30'), direct('10.255.23.0/30')],
        { lfib: [pop(toCe2, 'pe2', '10.255.23.2'), pop(toCe1, 'pe1', '10.255.12.1')] },
      ),
      router(
        'pe2',
        'PE2',
        650,
        [
          iface('pe2-p', '10.255.23.2', 30, '02:00:00:00:02:02'),
          iface('pe2-c', '10.0.2.1', 24, '02:00:00:00:02:01'),
          iface('pe2-lo', PE2_LOOPBACK, 32, '02:00:00:00:02:03'),
        ],
        [direct('10.0.2.0/24'), direct('10.255.23.0/30'), via('10.255.12.0/30', '10.255.23.1')],
        {
          ftn: [
            { prefix: `${PE1_LOOPBACK}/32`, push: [labelIn(toCe1, 'p1')], nextHop: '10.255.23.1' },
          ],
          vpn: [{ prefix: '10.0.1.0/24', label: VPN_TO_CE1, egress: PE1_LOOPBACK }],
          lfib: [
            { inLabel: labelIn(toCe2, 'pe2'), action: 'pop' },
            { inLabel: VPN_TO_CE2, action: 'pop' },
          ],
        },
      ),
      {
        id: 'ce2',
        type: 'server',
        position: { x: 650, y: 100 },
        data: { label: 'CE2', role: 'server', layerId: 'l7', ip: '10.0.2.10' },
      },
    ],
    edges: [
      { id: 'ce1-pe1', source: 'ce1', target: 'pe1', targetHandle: 'pe1-c' },
      { id: 'pe1-p1', source: 'pe1', target: 'p1', sourceHandle: 'pe1-p', targetHandle: 'p-1' },
      { id: 'p1-pe2', source: 'p1', target: 'pe2', sourceHandle: 'p-2', targetHandle: 'pe2-p' },
      { id: 'pe2-ce2', source: 'pe2', target: 'ce2', sourceHandle: 'pe2-c' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

export default function MplsL3vpnDemo() {
  const [php, setPhp] = useState(true);
  const [cleared, setCleared] = useState<MplsRouter | null>(null);
  return (
    <DemoShell
      title="MPLS L3VPN"
      desc="Send a ping across a provider whose core forwards by labels, and work out which labels are on it."
    >
      <NetlabProvider key={`${php}-${cleared}`} topology={mplsTopology(php, cleared)}>
        <SimulationProvider>
          <MplsL3vpnDemoInner php={php} onPhp={setPhp} cleared={cleared} onClear={setCleared} />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}

function MplsL3vpnDemoInner({
  php,
  onPhp,
  cleared,
  onClear,
}: {
  php: boolean;
  onPhp: (php: boolean) => void;
  cleared: MplsRouter | null;
  onClear: (router: MplsRouter | null) => void;
}) {
  const t = useT();
  const { engine, state } = useSimulation();
  const { topology } = useNetlabContext();
  const inFlight = useJourneyInFlight();
  const [trace, setTrace] = useState<PacketTrace | null>(null);
  const run = readMplsRun(trace, topology);
  const sending = run !== null && inFlight;
  const shown = run !== null && !inFlight ? run : null;
  const ldp = toCe2;
  const imported = installVpnv4Route([blue], {
    rd: blue.rd,
    prefix: '10.0.2.0/24',
    routeTargets: blue.exportRts,
    nextHopPe: PE2_LOOPBACK,
    vpnLabel: VPN_TO_CE2,
  });

  // The send the challenge tests call: start over, then ping CE2.
  const send = async () => setTrace(await mplsLessonActions(engine).send());
  const stackText = (labels: readonly number[] | undefined) =>
    labels?.length ? labels.join(' / ') : '—';
  const onCable = (nodeId: string) =>
    trace?.hops.find((hop) => hop.nodeId === nodeId && hop.event === 'forward' && !hop.mpls)?.step;

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
      <LessonStepBar step={false} />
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
          {/* The rules, not the result: which labels reach PE2 is the question below. */}
          <LessonText testId="lesson-brief">
            <strong>{t('How the two labels work', '2 つのラベルのしくみ')}</strong>
            <div data-testid="mpls-ldp-brief">
              {t(
                'Outer label (LDP): it carries the packet across the core to PE2. Each router advertises a label for PE2’s loopback, 192.0.2.2/32, the address BGP gives as the next hop of customer blue’s route. A router always sends a packet with the label the next router advertised. Label 3 (implicit null) is special: it means “take the label off before you send it to me”, and is never on a link itself. The customer route 10.0.2.0/24 rides on the VPN label from BGP, not on an LDP label.',
                '外側のラベル（LDP）：コアを越えて PE2 まで運ぶためのものです。各ルータは、PE2 のループバック 192.0.2.2/32（BGP が顧客 blue の経路の次の行き先として示すアドレス）にラベルを 1 つ決めて知らせます。ルータはいつも「次のルータが知らせたラベル」を付けて送ります。ラベル 3（implicit null）は特別で、「こちらへ送る前にラベルを外して」という意味です。3 そのものが回線に流れることはありません。顧客の経路 10.0.2.0/24 は VPN ラベル（BGP から）で運ばれ、LDP のラベルではありません。',
              )}
            </div>
            <div style={{ marginTop: 6 }}>
              {t(
                'Inner label (VPN): PE2 advertised customer blue’s route to PE1 over BGP (VPNv4, RFC 4364) with label 24010. PE1 puts it under the outer label. The core never looks at it; PE2 uses it to choose blue’s routing table (VRF).',
                '内側のラベル（VPN）：PE2 は顧客 blue の経路を、ラベル 24010 を付けて BGP（VPNv4、RFC 4364）で PE1 に知らせました。PE1 はこれを外側のラベルの下に付けます。コアはこのラベルを見ません。PE2 はこれで blue の経路表（VRF）を選びます。',
              )}
            </div>
          </LessonText>
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>
              {t(
                'What the routers advertised (worked out, not sent)',
                '知らされているラベル（計算のみ、送信はしない）',
              )}
            </div>
            <div data-testid="mpls-mapping" style={{ lineHeight: 1.7 }}>
              {t(
                `For FEC ${PE2_LOOPBACK}/32 (PE2’s loopback):`,
                `FEC ${PE2_LOOPBACK}/32（PE2 のループバック）あて:`,
              )}{' '}
              <span style={{ fontFamily: 'monospace' }}>
                {ldp.mappings
                  .filter((m) => m.routerId !== 'pe1')
                  .map((m) =>
                    m.routerId === 'pe2'
                      ? `PE2 ${php ? '3 (implicit null)' : m.label}`
                      : `P ${m.label}`,
                  )
                  .join(', ')}
              </span>
            </div>
            <div data-testid="vpnv4-route">
              VPNv4: {imported[0]?.routes[0]?.prefix} RT {blue.importRts[0]?.value}
              {t(', label ', '、ラベル ')}
              {VPN_TO_CE2}
            </div>
            <div data-testid="mpls-ldp" style={{ color: 'var(--netlab-text-secondary)' }}>
              {ldp.converged
                ? t(`LDP: converged in ${ldp.steps} steps`, `LDP: ${ldp.steps} ステップで収束`)
                : t(`LDP: pending in ${ldp.steps} steps`, `LDP: ${ldp.steps} ステップ時点で未収束`)}
            </div>
            <div data-testid="mpls-php">
              {php
                ? t(
                    'PE2 asks for PHP: it advertises label 3.',
                    'PHP 有効：PE2 はラベル 3 を知らせています。',
                  )
                : t(
                    'PHP disabled: PE2 advertises a label of its own.',
                    'PHP 無効：PE2 は自分のラベルを知らせています。',
                  )}
            </div>
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              {/* Names what PE2 does, not what follows from it. */}
              <button
                type="button"
                data-testid="mpls-php-disable"
                disabled={sending}
                style={{ ...LESSON_BUTTON, minHeight: 44 }}
                onClick={() => onPhp(!php)}
              >
                {php
                  ? t('Make PE2 advertise label 16002', 'PE2 が知らせるラベルを 16002 にする')
                  : t('Make PE2 advertise label 3 again', 'PE2 が知らせるラベルを 3 に戻す')}
              </button>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                {t('Clear the label table of', 'ラベル表を消すルータ')}
                <select
                  data-testid="mpls-clear-labels"
                  value={cleared ?? ''}
                  disabled={sending}
                  style={{ minHeight: 44, minWidth: 88, fontSize: 13 }}
                  onChange={(event) =>
                    onClear(MPLS_ROUTERS.find((router) => router === event.target.value) ?? null)
                  }
                >
                  <option value="">{t('(none)', '（なし）')}</option>
                  {MPLS_ROUTERS.map((router) => (
                    <option key={router} value={router}>
                      {topology.nodes.find((node) => node.id === router)?.data.label ?? router}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <PredictAndSend
            prefix="mpls"
            questions={[mplsQuestion(cleared, run)]}
            sendLabel={{ en: 'Send the ping', ja: 'ping を送る' }}
            onSend={() => void send()}
            onAgain={() => {
              engine.clear();
              setTrace(null);
            }}
            revealed={shown !== null}
            sending={sending}
            why={shown ? mplsWhy(shown) : undefined}
          />
          {shown ? (
            <>
              <div style={LESSON_CARD}>
                <div style={LESSON_LABEL}>{t('Labels on each link', '各リンクでのラベル')}</div>
                <div data-testid="mpls-stack-pe1-p">PE1 → P: {stackText(shown.intoP)}</div>
                <div data-testid="mpls-stack">P → PE2: {stackText(shown.intoPe2)}</div>
                <div data-testid="mpls-status" style={{ marginTop: 6 }}>
                  {shown.drop
                    ? t(
                        `Dropped at ${shown.drop.label}: it has no entry for the label`,
                        `${shown.drop.label} で捨てられました：そのラベルの登録がありません`,
                      )
                    : t(
                        'Delivered to CE2 by labels across the core',
                        'ラベルでコアを越え、CE2 に届きました',
                      )}
                </div>
              </div>
              <PacketBytes
                testId="mpls-hex"
                places={[
                  { id: 'pe1-p', label: { en: 'PE1 → P', ja: 'PE1 → P' }, step: onCable('pe1') },
                  { id: 'p-pe2', label: { en: 'P → PE2', ja: 'P → PE2' }, step: onCable('p1') },
                ]}
              />
            </>
          ) : null}
          {/* From the start; reached only by the ping on this network. */}
          <LessonChallenges
            lessonId="mpls-l3vpn"
            challenges={mplsL3vpnChallenges(mplsObservation(state, topology))}
            pending={inFlight}
          />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}
