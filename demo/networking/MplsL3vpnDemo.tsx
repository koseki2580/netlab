import { useEffect, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { convergeLdp } from '../../src/layers/l3-network/tunneling/MplsLdp';
import { installVpnv4Route } from '../../src/layers/l3-network/tunneling/MplsVrf';
import { PacketStructureViewer } from '../../src/components/simulation/PacketStructureViewer';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { RouterInterface } from '../../src/types/routing';
import type { NetlabNode, NetworkTopology } from '../../src/types/topology';
import type { MplsTables, VrfConfig } from '../../src/types/tunneling';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_PANEL } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { useNetlabContext } from '../../src/components/NetlabContext';
import {
  MPLS_ROUTERS,
  mplsL3vpnChallenges,
  mplsLessonActions,
  mplsObservation,
  type MplsRouter,
} from './mplsL3vpnChallenges';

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
        position: { x: 80, y: 250 },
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
        position: { x: 820, y: 250 },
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
      desc="Send a packet across an MPLS provider: LDP labels, a VPN label, and PHP, pushed, swapped and popped by the engine."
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
  const [run, setRun] = useState<{
    intoP: number[];
    intoPe2: number[];
    delivered: boolean;
    droppedAt: string | null;
  } | null>(null);
  const ldp = toCe2;
  const imported = installVpnv4Route([blue], {
    rd: blue.rd,
    prefix: '10.0.2.0/24',
    routeTargets: blue.exportRts,
    nextHopPe: PE2_LOOPBACK,
    vpnLabel: VPN_TO_CE2,
  });

  // The stacks on each link are what the engine put on the wire. The send is
  // the one the challenge tests call: start over, then ping CE2.
  const send = async () => {
    const trace = await mplsLessonActions(engine).send();
    if (!trace) return;
    const after = (nodeId: string) =>
      trace.hops.find((hop) => hop.nodeId === nodeId && hop.mpls)?.mpls?.after ?? [];
    const onCable = trace.hops.find(
      (hop) => hop.nodeId === 'pe1' && hop.event === 'forward' && !hop.mpls,
    );
    engine.selectTrace(trace.packetId);
    if (onCable) engine.selectHop(onCable.step);
    const drop = trace.hops.find((hop) => hop.event === 'drop');
    setRun({
      intoP: after('pe1'),
      intoPe2: after('p1'),
      delivered: trace.status === 'delivered',
      droppedAt: drop
        ? (topology.nodes.find((n) => n.id === drop.nodeId)?.data.label ?? null)
        : null,
    });
  };
  useEffect(() => {
    void send();
    // Each topology is a new engine; send once on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);
  const stackText = (labels: readonly number[] | undefined) =>
    labels?.length ? labels.join(' / ') : '—';

  return (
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
        <NetlabCanvas style={{ height: 300 }} />
        <div data-testid="mpls-hex">
          <PacketStructureViewer />
        </div>
      </section>
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div data-testid="lesson-brief" style={{ ...LESSON_PANEL, fontSize: 12, lineHeight: 1.7 }}>
          <strong>{t('How the two labels work', '2 つのラベルのしくみ')}</strong>
          {/* The default screen has PHP on, where P pops; "P always swaps"
                contradicted the stack shown below it. */}
          <div data-testid="mpls-ldp-brief">
            {php
              ? t(
                  'LDP: each router advertises a label for PE2’s loopback, 192.0.2.2/32, the address BGP names as the next hop of customer blue’s route. P advertises 16001; PE2, with PHP on as now, advertises label 3 (implicit null). A router sends a packet with the label its next router asked for, so PE1 sends 16001 to P, and P pops the transport label instead of swapping it. This outer transport label only carries the packet across the core to PE2; the customer route 10.0.2.0/24 rides on the VPN label from BGP, not on an LDP label.',
                  'LDP：各ルータは、PE2 のループバック 192.0.2.2/32（BGP が顧客 blue の経路の次の行き先として示すアドレス）にラベルを 1 つ決めて知らせます。P は 16001 です。いまは PHP が有効なので、PE2 はラベル 3（implicit null）を知らせます。パケットには「次のルータが指定したラベル」を付けて送るので、PE1 は P へ 16001 を付けて送り、P はトランスポートラベルを付け替えずに外します。この外側のトランスポートラベルは、コアを越えて PE2 まで運ぶためだけのものです。顧客の経路 10.0.2.0/24 は VPN ラベル（BGP から）で運ばれ、LDP のラベルではありません。',
                )
              : t(
                  'LDP: each router advertises a label for PE2’s loopback, 192.0.2.2/32, the address BGP names as the next hop of customer blue’s route — P 16001, PE2 16002. A router sends a packet with the label its next router asked for, so with PHP off P swaps 16001 for 16002. This outer transport label only carries the packet across the core to PE2; the customer route 10.0.2.0/24 rides on the VPN label from BGP, not on an LDP label.',
                  'LDP：各ルータは、PE2 のループバック 192.0.2.2/32（BGP が顧客 blue の経路の次の行き先として示すアドレス）にラベルを 1 つ決めて知らせます（P は 16001、PE2 は 16002）。パケットには「次のルータが指定したラベル」を付けて送るので、PHP が無効なら P は 16001 を 16002 に付け替えます。この外側のトランスポートラベルは、コアを越えて PE2 まで運ぶためだけのものです。顧客の経路 10.0.2.0/24 は VPN ラベル（BGP から）で運ばれ、LDP のラベルではありません。',
                )}
          </div>
          <div>
            {t(
              'VPN: PE2 learned customer blue’s route over BGP (VPNv4) and gave it label 24010. PE1 puts 24010 underneath; it is untouched in the core, and PE2 uses it to pick the VRF (blue) to deliver into.',
              'VPN：PE2 は顧客 blue の経路を BGP（VPNv4）で知らせ、ラベル 24010 を付けました。PE1 はこの 24010 を内側に付けます。コアでは触られず、PE2 はこれを見て届け先の VRF（blue）を選びます。',
            )}
          </div>
          <div>
            {t(
              'PHP (penultimate hop popping): PE2 advertises the reserved label 3, “implicit null”, meaning “pop it before me”. P then removes the transport label, and only 24010 reaches PE2 — one lookup fewer. Label 3 itself never appears on a link.',
              'PHP（最後から 2 番目のホップでの取り外し）：PE2 は予約ラベル 3「implicit null」（手前で外して、という意味）を知らせます。すると P がトランスポートラベルを外し、PE2 には 24010 だけが届くので、検索が 1 回減ります。3 というラベル自体が回線に流れることはありません。',
            )}
          </div>
        </div>
        {/* The control names what PE2 does, not the outcome: the learner works out
            that a real label instead of 3 means P swaps rather than pops. */}
        <button type="button" data-testid="mpls-php-disable" onClick={() => onPhp(!php)}>
          {php
            ? t(
                'PE2: advertise label 16002 for its loopback (instead of 3)',
                'PE2 がループバックに知らせるラベルを 16002 にする（3 をやめる）',
              )
            : t(
                'PE2: advertise label 3 (implicit null) again',
                'PE2 が知らせるラベルを 3（implicit null）に戻す',
              )}
        </button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          {t('Clear the label table of', 'ラベル表を消すルータ')}
          <select
            data-testid="mpls-clear-labels"
            value={cleared ?? ''}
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
        {/* From the start, near the controls, not under the long packet dump. */}
        <LessonChallenges
          lessonId="mpls-l3vpn"
          challenges={mplsL3vpnChallenges(mplsObservation(state, topology))}
        />
        <div style={LESSON_PANEL}>
          <h3 style={{ marginTop: 0 }}>
            {t('LDP (worked out, not sent)', 'LDP（計算のみ、送信はしない）')}
          </h3>
          <div data-testid="mpls-ldp">
            {ldp.converged
              ? t(`LDP: converged in ${ldp.steps} steps`, `LDP: ${ldp.steps} ステップで収束`)
              : t(`LDP: pending in ${ldp.steps} steps`, `LDP: ${ldp.steps} ステップ時点で未収束`)}
          </div>
          <div data-testid="mpls-mapping">
            {t(
              `Label mapping for FEC ${PE2_LOOPBACK}/32 (PE2’s loopback):`,
              `FEC ${PE2_LOOPBACK}/32（PE2 のループバック）のラベル割り当て:`,
            )}{' '}
            {ldp.mappings
              .map((m) =>
                php && m.routerId === 'pe2'
                  ? `${m.routerId}:3 (implicit null)`
                  : `${m.routerId}:${m.label}`,
              )
              .join(' ')}
          </div>
        </div>
        <div style={LESSON_PANEL}>
          <h3 style={{ marginTop: 0 }}>L3VPN</h3>
          <div data-testid="vpnv4-route">
            VPNv4: {imported[0]?.routes[0]?.prefix} RT {blue.importRts[0]?.value}
          </div>
          <div data-testid="mpls-stack-pe1-p">
            {t('Labels PE1 → P:', 'ラベル PE1 → P:')} {stackText(run?.intoP)}
          </div>
          <div data-testid="mpls-stack">
            {t('Labels P → PE2:', 'ラベル P → PE2:')} {stackText(run?.intoPe2)}
          </div>
          <div data-testid="mpls-status">
            {!run
              ? '—'
              : run.delivered
                ? t(
                    'Delivered to CE2 by labels across the core',
                    'ラベルでコアを越え、CE2 に届きました',
                  )
                : t(
                    `Dropped at ${run.droppedAt ?? '?'}: it has no entry for the label`,
                    `${run.droppedAt ?? '?'} で捨てられました：そのラベルの登録がありません`,
                  )}
          </div>
          <div data-testid="mpls-php">
            {php
              ? t(
                  'PHP active: penultimate hop pops transport label',
                  'PHP 有効: 最後から2番目のホップがトランスポートラベルを外します',
                )
              : t(
                  'PHP disabled: transport label remains',
                  'PHP 無効: トランスポートラベルは残ります',
                )}
          </div>
        </div>
      </aside>
    </div>
  );
}
