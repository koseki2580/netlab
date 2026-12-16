/**
 * The flow observability lesson (REQ-680): 8 packets of known flows cross R1,
 * which counts every one per flow (NetFlow, RFC 3954), and SW1, which copies
 * one packet in N (sFlow, RFC 3176). The records are read from R1's NetFlow
 * cache in the simulator's traces. The simulator's sFlow sampler starts afresh
 * for each packet it is given, so SW1 is configured to hand over every packet
 * (rate 1) and this module applies the 1-in-N count to the packets whose trace
 * crosses SW1, with the sampler's own rule (the Nth, 2Nth, ... packet). The
 * estimate is samples × N, as a collector computes it.
 *
 * Simplified: SW1 copies exactly every Nth packet, so a run can be predicted
 * and repeated; real sFlow picks at random with a mean of N. R1's records are
 * read from its cache; a real router exports them when a flow ends or a timer
 * runs out.
 */
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import { simChallenge } from './simChallengeKit';

export type FlowName = 'video' | 'dns';

export interface ObservabilitySettings {
  /** SW1 copies one packet in this many. */
  readonly rate: number;
  /** The DNS query's place among the 8 packets, from 1. */
  readonly dnsAt: number;
  /** How many connections carry the video. */
  readonly connections: 1 | 2;
}

export const OBSERVABILITY_START: ObservabilitySettings = { rate: 4, dnsAt: 2, connections: 1 };
export const SFLOW_RATES: readonly number[] = [1, 2, 4, 8];
export const PACKETS = 8;

/** The lesson's network: a client, R1 running NetFlow, SW1 handing every packet it forwards to sFlow, a server. */
export function buildTopology(): NetworkTopology {
  return {
    nodes: [
      {
        id: 'client-1',
        type: 'client',
        position: { x: 70, y: 220 },
        data: {
          label: 'Client',
          role: 'client',
          layerId: 'l7',
          ip: '10.0.0.10',
          mac: '02:00:00:00:00:10',
        },
      },
      {
        id: 'router-1',
        type: 'router',
        position: { x: 270, y: 220 },
        data: {
          label: 'R1',
          role: 'router',
          layerId: 'l3',
          netflow: { enabled: true, inactiveTimeoutMs: 15_000 },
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
              ipAddress: '203.0.113.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:01:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.0.0/24', nextHop: 'direct', metric: 0 },
            { destination: '203.0.113.0/24', nextHop: 'direct', metric: 0 },
          ],
        },
      },
      {
        id: 'switch-1',
        type: 'switch',
        position: { x: 480, y: 220 },
        data: {
          label: 'SW1',
          role: 'switch',
          layerId: 'l2',
          sflow: { enabled: true, rate: 1 },
          ports: [
            { id: 'p0', name: 'p0', macAddress: '02:00:00:00:02:00' },
            { id: 'p1', name: 'p1', macAddress: '02:00:00:00:02:01' },
          ],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 690, y: 220 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '203.0.113.10',
          mac: '02:00:00:00:00:20',
        },
      },
    ],
    edges: [
      { id: 'e-client-r1', source: 'client-1', target: 'router-1' },
      { id: 'e-r1-sw1', source: 'router-1', target: 'switch-1' },
      { id: 'e-sw1-server', source: 'switch-1', target: 'server-1' },
    ],
    areas: [],
    routeTables: new Map([
      [
        'router-1',
        [
          {
            destination: '10.0.0.0/24',
            nextHop: 'direct',
            metric: 0,
            protocol: 'static',
            adminDistance: 1,
            nodeId: 'router-1',
          },
          {
            destination: '203.0.113.0/24',
            nextHop: 'direct',
            metric: 0,
            protocol: 'static',
            adminDistance: 1,
            nodeId: 'router-1',
          },
        ],
      ],
    ]),
  };
}

export interface BatchPacket {
  /** Its place, from 1. */
  readonly place: number;
  readonly flow: FlowName;
  readonly srcPort: number;
  readonly dstPort: number;
}

/** The 8 packets in order; with two video connections they take turns. */
export function batchOf(settings: ObservabilitySettings): BatchPacket[] {
  let video = 0;
  return Array.from({ length: PACKETS }, (_, at) => {
    const place = at + 1;
    if (place === settings.dnsAt) return { place, flow: 'dns', srcPort: 53000, dstPort: 53 };
    const srcPort = 50001 + (video++ % settings.connections);
    return { place, flow: 'video', srcPort, dstPort: 443 };
  });
}

export function observedPacket(
  srcPort: number,
  dstPort: number,
  data: string,
  packetId: string,
): InFlightPacket {
  return buildUdpPacket({
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    srcPort,
    dstPort,
    srcMac: '02:00:00:00:00:10',
    dstMac: '02:00:00:00:00:20',
    packetId,
    timestamp: 3_000,
    payload: { layer: 'raw', data },
  });
}

export interface FlowRecord {
  readonly flow: FlowName;
  readonly srcPort: number;
  readonly dstPort: number;
  readonly packets: number;
  readonly bytes: number;
}

export interface BatchResult {
  readonly settings: ObservabilitySettings;
  readonly packets: readonly BatchPacket[];
  /** R1's cache, one record per flow. */
  readonly records: readonly FlowRecord[];
  /** The packets SW1 copied. */
  readonly samples: readonly BatchPacket[];
  /** Packets per flow as sFlow estimates them: samples × N. */
  readonly estimate: Readonly<Record<FlowName, number>>;
}

function readBatch(
  settings: ObservabilitySettings,
  packets: readonly BatchPacket[],
  traces: readonly (PacketTrace | undefined)[],
): BatchResult {
  const records = new Map<string, FlowRecord>();
  const samples: BatchPacket[] = [];
  let crossedSw1 = 0;
  traces.forEach((trace, at) => {
    if (trace?.hops.some((hop) => hop.observabilityTrace?.kind === 'sflow:sampled')) {
      crossedSw1 += 1;
      if (crossedSw1 % settings.rate === 0) samples.push(packets[at]!);
    }
    const { flow, srcPort, dstPort } = packets[at]!;
    for (const { observabilityTrace: seen } of trace?.hops ?? []) {
      if (seen?.kind === 'netflow:flow-update')
        records.set(seen.flowKey, {
          flow,
          srcPort,
          dstPort,
          packets: seen.packets,
          bytes: seen.bytes,
        });
    }
  });
  const estimated = (flow: FlowName) =>
    samples.filter((sample) => sample.flow === flow).length * settings.rate;
  return {
    settings,
    packets,
    records: [...records.values()],
    samples,
    estimate: { video: estimated('video'), dns: estimated('dns') },
  };
}

let batches = 0;

/** Sends the 8 packets through empty caches and reads what R1 and SW1 recorded. */
export async function sendBatch(
  engine: Pick<SimulationEngine, 'clear' | 'send' | 'getState'>,
  settings: ObservabilitySettings,
): Promise<BatchResult> {
  engine.clear();
  const packets = batchOf(settings);
  batches += 1;
  const idOf = (place: number) => `observability-batch-${batches}-${place}`;
  for (const { place, flow, srcPort, dstPort } of packets)
    await engine.send(
      observedPacket(srcPort, dstPort, flow === 'dns' ? 'dns query' : 'video data', idOf(place)),
    );
  const { traces } = engine.getState();
  return readBatch(
    settings,
    packets,
    packets.map(({ place }) => traces.find((trace) => trace.packetId === idOf(place))),
  );
}

export type SeenFlows = 'video' | 'dns' | 'both';

/** Which flows a collector that has only the samples knows about. */
export function seenFlows(result: BatchResult): SeenFlows {
  const video = result.estimate.video > 0;
  const dns = result.estimate.dns > 0;
  return video && dns ? 'both' : dns ? 'dns' : 'video';
}

const line = (en: string, ja: string): Bilingual => ({ en, ja });

/** Goals reached by what the simulator recorded of the last run. */
export function observabilityChallenges(result: BatchResult | null): Challenge[] {
  const reachedBy = (reached: (run: BatchResult) => boolean) =>
    result && reached(result) ? result : null;
  return [
    simChallenge({
      id: 'see-query',
      goal: line(
        'Make sFlow see both the video and the DNS query while SW1 still copies only 2 of the 8 packets.',
        'SW1 がコピーするのは 8 個のうち 2 個だけのまま、sFlow に動画と DNS の問い合わせの両方が見えるようにしてください。',
      ),
      hint: line(
        'Which places in the line does SW1 copy at this rate?',
        'この割合のとき、SW1 がコピーするのは何番目と何番目でしょう。',
      ),
      placeholder: line(
        'Only copied packets are seen.',
        '見えるのはコピーされたパケットだけです。',
      ),
      facts: reachedBy((run) => run.samples.length === 2 && seenFlows(run) === 'both'),
      why: (run) =>
        line(
          `The query was packet ${run.settings.dnsAt}, one SW1 copies. But its one packet now stands for ${run.estimate.dns}, and the ${PACKETS - 1} of the video for ${run.estimate.video}: seeing a small flow is luck, and its estimate is far off.`,
          `問い合わせは ${run.settings.dnsAt} 番目で、ちょうど SW1 がコピーする位置でした。ただし、たった 1 個が ${run.estimate.dns} 個と見積もられ、${PACKETS - 1} 個あった動画は ${run.estimate.video} 個になりました。小さなフローが見えるかは運しだいで、見えても見積もりは大きく外れます。`,
        ),
    }),
    simChallenge({
      id: 'third-record',
      goal: line(
        'Make R1 keep three flow records for the same 8 packets.',
        '同じ 8 個のパケットで、R1 のフローの記録を 3 件にしてください。',
      ),
      hint: line(
        'A record belongs to one set of addresses, ports and protocol. Which of them can you change?',
        '記録は、アドレス・ポート・プロトコルの組ごとに 1 件です。このうち変えられるのはどれでしょう。',
      ),
      placeholder: line('One record per flow.', '記録はフローごとに 1 件です。'),
      facts: reachedBy((run) => run.records.length === 3),
      why: (run) => {
        const ports = run.records.filter((r) => r.flow === 'video').map((r) => r.srcPort);
        return line(
          `The second connection has its own source port (${ports.join(' and ')}), so to R1 it is another flow, though the viewer sees one video. The counts still add up to ${PACKETS}.`,
          `2 本目の接続は送信元ポートがちがう（${ports.join(' と ')}）ので、見る人には 1 つの動画でも、R1 にとっては別のフローです。数の合計は ${PACKETS} のままです。`,
        );
      },
    }),
    simChallenge({
      id: 'all-dns',
      goal: line(
        'Make sFlow report that all 8 packets were DNS, though 7 were video.',
        '7 個は動画なのに、sFlow が「8 個とも DNS」と報告するようにしてください。',
      ),
      hint: line(
        'How few samples can speak for all 8 packets?',
        '8 個全部を代表するサンプルは、最少で何個でしょう。',
      ),
      placeholder: line('The estimate is samples × N.', '見積もりはサンプル数 × N です。'),
      facts: reachedBy((run) => run.estimate.dns === PACKETS && run.estimate.video === 0),
      why: (run) =>
        line(
          `SW1 copied one packet, number ${run.samples[0]!.place}, and it was the query: 1 × ${run.settings.rate} = ${run.estimate.dns} DNS packets. The method is sound only with many samples: the error is at most about 196 ÷ √samples percent (95 % of the time), so roughly 2 % with 10,000 samples and meaningless with one.`,
          `SW1 がコピーしたのは ${run.samples[0]!.place} 番目の 1 個だけで、それが問い合わせでした。1 × ${run.settings.rate} = DNS ${run.estimate.dns} 個です。この方法が正しく働くのは、サンプルが多いときだけです。誤差は（95 % の確率で）およそ 196 ÷ √サンプル数 % 以内なので、1 万個あれば約 2 %、1 個では意味がありません。`,
        ),
    }),
  ];
}
