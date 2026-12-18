import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { PacketHop } from '../../src/types/simulation';
import type { RouteEntry } from '../../src/types/routing';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_BUTTON } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  ecmpChallenges,
  ecmpLessonActions,
  ecmpObservation,
  FLOWS_PER_BURST,
  isSingleFlowTrace,
  SINGLE_FLOW_PORTS,
} from './ecmpChallenges';
import { useSettled } from './settledState';

function route(nodeId: string, destination: string, nextHop: string, metric = 0): RouteEntry {
  return {
    nodeId,
    destination,
    nextHop,
    metric,
    protocol: 'static',
    adminDistance: 1,
  };
}

export function ecmpTopology(): NetworkTopology {
  return {
    nodes: [
      {
        id: 'client-1',
        type: 'client',
        position: { x: 40, y: 220 },
        data: {
          label: 'Client',
          role: 'client',
          layerId: 'l7',
          ip: '10.0.0.10',
          mac: '02:00:00:00:00:10',
        },
      },
      {
        id: 'leaf-a',
        type: 'router',
        position: { x: 190, y: 220 },
        data: {
          label: 'Leaf A',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.0.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:01:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.12.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:01:01',
            },
            {
              id: 'eth2',
              name: 'eth2',
              ipAddress: '10.0.13.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:01:02',
            },
          ],
          staticRoutes: [
            { destination: '10.0.0.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.12.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.13.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: '10.0.12.2', metric: 10 },
            { destination: '10.0.4.0/24', nextHop: '10.0.13.2', metric: 10 },
          ],
        },
      },
      {
        id: 'spine-1',
        type: 'router',
        position: { x: 380, y: 120 },
        data: {
          label: 'Spine 1',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.12.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:02:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.24.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:02:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.12.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.24.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: '10.0.24.2', metric: 10 },
            { destination: '10.0.0.0/24', nextHop: '10.0.12.1', metric: 10 },
          ],
        },
      },
      {
        id: 'spine-2',
        type: 'router',
        position: { x: 380, y: 320 },
        data: {
          label: 'Spine 2',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.13.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:03:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.34.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:03:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.13.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.34.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: '10.0.34.2', metric: 10 },
            { destination: '10.0.0.0/24', nextHop: '10.0.13.1', metric: 10 },
          ],
        },
      },
      {
        id: 'leaf-b',
        type: 'router',
        position: { x: 570, y: 220 },
        data: {
          label: 'Leaf B',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.24.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:04:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.34.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:04:01',
            },
            {
              id: 'eth2',
              name: 'eth2',
              ipAddress: '10.0.4.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:04:02',
            },
          ],
          staticRoutes: [
            { destination: '10.0.24.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.34.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.4.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.0.0/24', nextHop: '10.0.24.1', metric: 10 },
            { destination: '10.0.0.0/24', nextHop: '10.0.34.1', metric: 10 },
          ],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 730, y: 220 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.4.10',
          mac: '02:00:00:00:00:20',
        },
      },
    ],
    edges: [
      { id: 'e-client-leaf-a', source: 'client-1', target: 'leaf-a' },
      { id: 'e-leaf-a-spine-1', source: 'leaf-a', target: 'spine-1' },
      { id: 'e-leaf-a-spine-2', source: 'leaf-a', target: 'spine-2' },
      { id: 'e-spine-1-leaf-b', source: 'spine-1', target: 'leaf-b' },
      { id: 'e-spine-2-leaf-b', source: 'spine-2', target: 'leaf-b' },
      { id: 'e-leaf-b-server', source: 'leaf-b', target: 'server-1' },
    ],
    areas: [],
    routeTables: new Map([
      [
        'leaf-a',
        [
          route('leaf-a', '10.0.0.0/24', 'direct'),
          route('leaf-a', '10.0.12.0/30', 'direct'),
          route('leaf-a', '10.0.13.0/30', 'direct'),
          route('leaf-a', '10.0.4.0/24', '10.0.12.2', 10),
          route('leaf-a', '10.0.4.0/24', '10.0.13.2', 10),
        ],
      ],
    ]),
  };
}

/** The path a decision took, as one comparable value. */
function decisionKey(hop: PacketHop): string {
  return `${hop.srcPort ?? ''}>${hop.ecmpTrace?.chosen.nextHop ?? ''}`;
}

/**
 * The decisions, one run per press of the button: a heading, how many flows
 * each next hop got, and — when a full run matches the one before it — a line
 * saying so, so the repeat is read rather than found by comparing rows.
 */
export function EcmpDecisions({ hops }: { hops: readonly PacketHop[] }) {
  const t = useT();

  if (hops.length === 0) {
    return (
      <p style={{ color: 'var(--netlab-text-secondary)', margin: 0 }}>
        {t('No ECMP flow sent yet.', 'まだ ECMP のフローを送っていません。')}
      </p>
    );
  }

  const runs: PacketHop[][] = [];
  for (let start = 0; start < hops.length; start += FLOWS_PER_BURST) {
    runs.push(hops.slice(start, start + FLOWS_PER_BURST));
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {runs.map((run, runIndex) => {
        const runNumber = runIndex + 1;
        const counts = new Map<string, number>();
        for (const hop of run) {
          const nextHop = hop.ecmpTrace?.chosen.nextHop ?? '—';
          counts.set(nextHop, (counts.get(nextHop) ?? 0) + 1);
        }
        const tally = [...counts.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([nextHop, count]) => t(`via ${nextHop}: ${count}`, `${nextHop} 経由: ${count}`))
          .join(' · ');
        const previous = runs[runIndex - 1];
        const repeats =
          previous !== undefined &&
          run.length === FLOWS_PER_BURST &&
          run.every((hop, index) => decisionKey(hop) === decisionKey(previous[index]!));

        return (
          <section
            key={runNumber}
            data-testid={`ecmp-run-${runNumber}`}
            style={{
              borderTop: runIndex === 0 ? undefined : '1px solid var(--netlab-border-subtle)',
              paddingTop: runIndex === 0 ? 0 : 10,
            }}
          >
            <h3
              data-testid={`ecmp-run-${runNumber}-heading`}
              style={{ fontSize: 13, margin: '0 0 2px' }}
            >
              {t(`Run ${runNumber}`, `${runNumber} 回目`)}
            </h3>
            <p
              data-testid={`ecmp-run-${runNumber}-tally`}
              style={{ fontFamily: 'monospace', fontSize: 12, margin: '0 0 6px' }}
            >
              {tally}
            </p>
            {repeats && (
              <p
                data-testid={`ecmp-run-${runNumber}-repeat`}
                style={{ fontSize: 12, lineHeight: 1.6, margin: '0 0 6px' }}
              >
                {t(
                  `Identical to run ${runIndex}: the same flow always hashes to the same path.`,
                  `${runIndex} 回目とまったく同じです。同じフローは、ハッシュ値が変わらないので必ず同じ経路を通ります。`,
                )}
              </p>
            )}
            <ul style={{ display: 'grid', gap: 6, listStyle: 'none', margin: 0, padding: 0 }}>
              {run.map((hop, flowIndex) => {
                const index = runIndex * FLOWS_PER_BURST + flowIndex;
                return (
                  <li key={`${hop.step}-${index}`} data-testid={`ecmp-decision-${index + 1}`}>
                    {/* One decision per flow, in sending order, so the row's
                        place in its run is the flow's number. */}
                    {t('flow', 'フロー')} {flowIndex + 1} · {t('source port', '送信元ポート')}{' '}
                    {hop.srcPort ?? '—'} · {t('bucket', 'バケット')}{' '}
                    {(hop.ecmpTrace?.bucket ?? 0) + 1}/{hop.ecmpTrace?.candidateCount}{' '}
                    {t('via', '→ 次ホップ')} {hop.ecmpTrace?.chosen.nextHop}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DemoInner() {
  const t = useT();
  const { sendPacket, state: latest } = useSimulation();
  const inFlight = useJourneyInFlight();
  // The rows wait for the packet to stop (REQ-647).
  const state = useSettled(latest, inFlight);
  const { topology } = useNetlabContext();
  const ecmpHops = useMemo(
    () =>
      state.traces
        .filter((trace) => !isSingleFlowTrace(trace))
        .flatMap((trace) => trace.hops.filter((hop) => hop.ecmpTrace)),
    [state.traces],
  );
  const singleHops = useMemo(
    () =>
      state.traces
        .filter(isSingleFlowTrace)
        .flatMap((trace) => trace.hops.filter((hop) => hop.ecmpTrace)),
    [state.traces],
  );
  const [port, setPort] = useState(SINGLE_FLOW_PORTS[0]!);

  // Eight flows that differ only in source port (each press adds a run), or
  // one flow from the port chosen. The same actions the challenge tests call.
  const { sendFlows, sendFlow } = ecmpLessonActions(sendPacket);

  return (
    <main
      data-lesson-grid=""
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 380px', height: '100%' }}
    >
      <div style={{ position: 'relative', minWidth: 0 }}>
        <NetlabCanvas />
      </div>
      <aside
        aria-label={t('ECMP controls', 'ECMP の操作')}
        style={{
          borderLeft: '1px solid var(--netlab-border-subtle)',
          background: 'var(--netlab-bg-panel)',
          color: 'var(--netlab-text-primary)',
          overflow: 'auto',
          padding: 14,
        }}
      >
        <div
          data-testid="lesson-brief"
          style={{
            border: '1px solid var(--netlab-border-subtle)',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 12,
            fontSize: 12,
            lineHeight: 1.7,
          }}
        >
          <strong>{t('How ECMP spreads traffic', 'ECMP の振り分け方')}</strong>
          <div>
            {t(
              'Leaf A has two equally good routes to 10.0.4.0/24: next hop 10.0.12.2 is Spine 1, next hop 10.0.13.2 is Spine 2. It does not alternate packet by packet: it hashes each flow’s addresses and ports and sends the whole flow along the path the hash picks — so a flow’s packets stay in order.',
              'Leaf A には 10.0.4.0/24 への同じくらい良い経路が 2 本あります。次ホップ 10.0.12.2 が Spine 1、10.0.13.2 が Spine 2 です。Leaf A はパケットごとに交互に振るのではなく、フローのアドレスとポートからハッシュ値を計算し、その値が選んだ経路へフロー全体を送ります。だから 1 つのフローのパケットは順番が崩れません。',
            )}
          </div>
          <div>
            {t(
              'Send the eight flows, or one flow from a source port you choose, and read which way Leaf A sent each. The split need not be even — with a handful of flows, one spine can carry more.',
              '8 本のフローをまとめて送るか、送信元ポートを選んで 1 本だけ送り、Leaf A がそれぞれをどちらへ送ったかを読んでください。振り分けは均等とは限らず、フローの数が少なければ片方に偏ることもあります。',
            )}
          </div>
        </div>

        <button type="button" data-testid="ecmp-send" onClick={sendFlows} style={LESSON_BUTTON}>
          {t('Send ECMP flows', 'ECMP のフローを送る')}
        </button>
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end', marginTop: 10 }}
        >
          <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
            {t('Source port', '送信元ポート')}
            <select
              data-testid="ecmp-single-port"
              value={port}
              onChange={(event) => setPort(Number(event.target.value))}
              style={{ fontFamily: 'monospace', fontSize: 12, minHeight: 44 }}
            >
              {SINGLE_FLOW_PORTS.map((candidate) => (
                <option key={candidate} value={candidate}>
                  {candidate}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            data-testid="ecmp-send-single"
            onClick={() => void sendFlow(port)}
            style={LESSON_BUTTON}
          >
            {t('Send one flow', '1 本だけ送る')}
          </button>
        </div>
        <section
          aria-label={t('ECMP decisions', 'ECMP の振り分け結果')}
          data-testid="demo-trace-log"
          style={{ marginTop: 12 }}
        >
          <h2
            style={{
              fontSize: 12,
              letterSpacing: 1,
              margin: '0 0 8px',
              textTransform: 'uppercase',
            }}
          >
            {t('ECMP Decisions', 'ECMP の振り分け結果')}
          </h2>
          <EcmpDecisions hops={ecmpHops} />
          {singleHops.length > 0 && (
            <ul
              data-testid="ecmp-single-decisions"
              style={{ display: 'grid', gap: 6, listStyle: 'none', margin: '10px 0 0', padding: 0 }}
            >
              {singleHops.map((hop, index) => (
                <li key={`${hop.step}-${index}`} data-testid={`ecmp-single-decision-${index + 1}`}>
                  {t('single flow', '単独のフロー')} {index + 1} ·{' '}
                  {t('source port', '送信元ポート')} {hop.srcPort ?? '—'} ·{' '}
                  {t('bucket', 'バケット')} {(hop.ecmpTrace?.bucket ?? 0) + 1}/
                  {hop.ecmpTrace?.candidateCount} {t('via', '→ 次ホップ')}{' '}
                  {hop.ecmpTrace?.chosen.nextHop}
                </li>
              ))}
            </ul>
          )}
        </section>
        <div style={{ marginTop: 12 }}>
          <LessonChallenges
            lessonId="ecmp"
            challenges={ecmpChallenges(ecmpObservation(latest, topology))}
            pending={inFlight}
          />
        </div>
        <div style={{ marginTop: 14 }}>
          <TraceSummary holdUnreached />
          <PacketTimeline holdUnreached />
        </div>
      </aside>
    </main>
  );
}

export default function EcmpDemo() {
  const topology = useMemo(() => ecmpTopology(), []);

  return (
    <DemoShell
      title="ECMP Multipath"
      desc="Equal-cost static routes hash UDP flows across two spine paths while each flow stays on one bucket."
    >
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <DemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
