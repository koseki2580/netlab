/**
 * The DSCP lesson's challenges (REQ-449), checked by what the simulation engine
 * did with the learner's last send: the class the R1 → R2 shaper put the packet
 * in. The DSCP is the upper six bits of the IP traffic-class byte (RFC 2474 §3);
 * a hop applies a per-hop behaviour only to the codepoints it is configured for,
 * and anything else gets the default behaviour (RFC 2474 §4.1). EF, DSCP 46, is
 * expedited forwarding for voice (RFC 3246, RFC 4594 §4.1).
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState, ShaperTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, simChallenge } from './simChallengeKit';

/** The markings the page offers for one packet, with their standard names. */
export const DSCP_CHOICES: readonly { readonly dscp: number; readonly name: string }[] = [
  { dscp: 0, name: 'BE / CS0' },
  { dscp: 10, name: 'AF11' },
  { dscp: 34, name: 'AF41' },
  { dscp: 46, name: 'EF' },
  { dscp: 48, name: 'CS6' },
];

export const dscpName = (dscp: number) =>
  DSCP_CHOICES.find((c) => c.dscp === dscp)?.name ?? `DSCP ${dscp}`;

/** The id prefix of the packets this page sends. */
const MARKED_PREFIX = 'dscp-mark-';
let markedSequence = 0;

/** A UDP packet from the Client to the Server with the given DSCP. */
function markedPacket(dscp: number, index: number, packetId: string, data: string): InFlightPacket {
  const packet = buildUdpPacket({
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    srcIp: '10.0.0.10',
    dstIp: '10.0.2.10',
    srcPort: 50000 + index,
    dstPort: 5004,
    srcMac: '02:00:00:00:00:10',
    dstMac: '02:00:00:00:00:20',
    timestamp: 2_000 + index,
    packetId,
    payload: { layer: 'raw', data },
  });
  return {
    ...packet,
    frame: { ...packet.frame, payload: { ...packet.frame.payload, dscp } },
  };
}

/**
 * The lesson's send button, called by the page (with `useSimulation().sendPacket`)
 * and by the tests (with the harness's). It does not clear: the shaper log keeps
 * every send.
 */
export function dscpLessonActions(sendPacket: (packet: InFlightPacket) => Promise<unknown>) {
  return {
    /** "Send the packet": one packet with the chosen DSCP. */
    sendMarked: async (dscp: number) => {
      markedSequence += 1;
      await sendPacket(
        markedPacket(dscp, 2, `${MARKED_PREFIX}${dscp}-${markedSequence}`, 'marked'),
      );
    },
  };
}

/** The shaper's decision on the learner's last single marked packet, or null. */
export interface DscpObservation {
  readonly shaped: ShaperTrace | null;
}

function shaperOf(trace: PacketTrace | null): ShaperTrace | null {
  if (!trace || !trace.packetId.startsWith(MARKED_PREFIX)) return null;
  return trace.hops.find((hop) => hop.shaperTrace)?.shaperTrace ?? null;
}

export function dscpObservation(state: SimulationState): DscpObservation {
  return { shaped: shaperOf(currentTrace(state)) };
}

/** The R1 → R2 shaper's classes, as the lesson's topology configures them. */
export function shaperClasses() {
  const edge = dscpTopology().edges.find((e) => e.id === 'e-r1-r2');
  return edge?.data?.link?.shaper?.classes ?? [];
}
const classOf = (id: string) => shaperClasses().find((c) => c.id === id);

/** Why the packet took that queue, and the byte its marking makes (REQ-661). */
export function dscpWhy(shaped: ShaperTrace): Bilingual {
  const { dscp, classId } = shaped;
  const tos = `0x${(dscp * 4).toString(16).toUpperCase().padStart(2, '0')}`;
  const listed = shaperClasses().some((c) => c.dscp.includes(dscp));
  const byte: Bilingual = {
    en: ` In the IP header DSCP is the upper six bits of the Traffic Class (old TOS) byte, so ${dscp} is sent as ${dscp} × 4 = ${tos}.`,
    ja: `DSCP は IP ヘッダの Traffic Class（昔の TOS）バイトの上位 6 ビットなので、${dscp} は ${dscp} × 4 ＝ ${tos} として送られます。`,
  };
  return listed
    ? {
        en: `R1 put it in ${classId}: ${dscp} is in that queue’s list.${byte.en}`,
        ja: `R1 は ${classId} に入れました。${dscp} がそのキューの一覧にあるからです。${byte.ja}`,
      }
    : {
        en: `R1 put it in ${classId}: no queue lists ${dscp}, so it falls into the default one${dscp === 0 ? '' : `, whatever the name ${dscpName(dscp)} promises elsewhere`}.${byte.en}`,
        ja: `R1 は ${classId} に入れました。${dscp} を一覧に載せたキューがないので、既定のキューに入ります。${dscp === 0 ? '' : `${dscpName(dscp)} という名前がほかの場所で何を意味していても同じです。`}${byte.ja}`,
      };
}

export function dscpChallenges(observation: DscpObservation): Challenge[] {
  const { shaped } = observation;
  const weight = (id: string) => classOf(id)?.weightPct ?? 0;
  const efList = (classOf('ef')?.dscp ?? []).join(', ');
  return [
    simChallenge({
      id: 'ef-queue',
      goal: {
        en: 'With one marked packet, get it into the shaper’s voice queue (class ef).',
        ja: '印を付けた 1 個のパケットを、シェーパーの音声用キュー（クラス ef）に入れてください。',
      },
      hint: {
        en: 'The shaper looks only at the DSCP. Which codepoint does the standard reserve for voice-like traffic?',
        ja: 'シェーパーが見るのは DSCP だけです。音声のような通信のために標準で決められている値はどれでしょう。',
      },
      placeholder: {
        en: 'The shaper puts a packet in a class only by the DSCP it carries.',
        ja: 'シェーパーは、パケットが運ぶ DSCP だけを見てクラスを決めます。',
      },
      facts: shaped?.classId === 'ef' ? shaped : null,
      why: (f) => ({
        en: `DSCP ${f.dscp} (${dscpName(f.dscp)}) is in the ef class’s list, so the shaper queued it as ${f.classId}, the class with ${weight(f.classId)}% of the link. EF is expedited forwarding: low delay and low loss for voice.`,
        ja: `DSCP ${f.dscp}（${dscpName(f.dscp)}）は ef クラスの一覧にあるので、シェーパーは ${f.classId} としてキューに入れました。回線の ${weight(f.classId)}% を持つクラスです。EF は Expedited Forwarding で、音声のために遅延と損失を小さくします。`,
      }),
    }),
    simChallenge({
      id: 'marked-but-be',
      goal: {
        en: 'Send one packet with a non-zero DSCP that the shaper still treats as best effort (class be).',
        ja: '0 以外の DSCP を付けたのに、シェーパーがベストエフォート（クラス be）として扱うパケットを 1 個送ってください。',
      },
      hint: {
        en: 'A marking only matters where a hop is configured for it. Which codepoints does this shaper list?',
        ja: '印が効くのは、その値を扱うように設定されたところだけです。このシェーパーが一覧に載せている値はどれでしょう。',
      },
      placeholder: {
        en: 'A codepoint the shaper has no class for falls into its default class.',
        ja: 'シェーパーにクラスがない値は、既定のクラスに入ります。',
      },
      facts: shaped && shaped.dscp !== 0 && shaped.classId === 'be' ? shaped : null,
      why: (f) => ({
        en: `DSCP ${f.dscp} (${dscpName(f.dscp)}) is a valid marking, but this shaper lists only ${efList} for ef, so the packet fell into the default class ${f.classId} with ${weight(f.classId)}% of the link. A codepoint does nothing on a hop that is not configured for it.`,
        ja: `DSCP ${f.dscp}（${dscpName(f.dscp)}）は正しい印ですが、このシェーパーは ef に ${efList} しか載せていないので、パケットは回線の ${weight(f.classId)}% を持つ既定のクラス ${f.classId} に入りました。設定されていないところでは、DSCP の値は何の効果もありません。`,
      }),
    }),
  ];
}

export function dscpTopology(): NetworkTopology {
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
        id: 'r1',
        type: 'router',
        position: { x: 260, y: 220 },
        data: {
          label: 'R1',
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
              ipAddress: '10.0.1.1',
              prefixLength: 30,
              macAddress: '02:00:00:00:01:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.0.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.1.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.2.0/24', nextHop: '10.0.1.2', metric: 10 },
          ],
        },
      },
      {
        id: 'r2',
        type: 'router',
        position: { x: 470, y: 220 },
        data: {
          label: 'R2',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.0.1.2',
              prefixLength: 30,
              macAddress: '02:00:00:00:02:00',
            },
            {
              id: 'eth1',
              name: 'eth1',
              ipAddress: '10.0.2.1',
              prefixLength: 24,
              macAddress: '02:00:00:00:02:01',
            },
          ],
          staticRoutes: [
            { destination: '10.0.1.0/30', nextHop: 'direct', metric: 0 },
            { destination: '10.0.2.0/24', nextHop: 'direct', metric: 0 },
            { destination: '10.0.0.0/24', nextHop: '10.0.1.1', metric: 10 },
          ],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 680, y: 220 },
        data: {
          label: 'Server',
          role: 'server',
          layerId: 'l7',
          ip: '10.0.2.10',
          mac: '02:00:00:00:00:20',
        },
      },
    ],
    edges: [
      { id: 'e-client-r1', source: 'client-1', target: 'r1' },
      {
        id: 'e-r1-r2',
        source: 'r1',
        target: 'r2',
        data: {
          link: {
            bandwidthBps: 1_000_000,
            propagationDelayMs: 10,
            shaper: {
              classes: [
                { id: 'ef', dscp: [46], weightPct: 80, queueDepthSegments: 8 },
                { id: 'be', dscp: [], weightPct: 20, queueDepthSegments: 8, default: true },
              ],
            },
          },
        },
      },
      { id: 'e-r2-server', source: 'r2', target: 'server-1' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}
