/**
 * Challenges for the multicast snooping lesson (REQ-449): reached by what the
 * simulation engine did with the learner's last send — where each copy of the
 * group datagram went, and where it stopped — not by a model of the controls.
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import type { DiagramNote } from '../course/courseSteps';
import type { MulticastTableEntry } from '../../src/layers/l2-datalink/MulticastTable';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import {
  packetEnd,
  type PacketHop,
  type PacketTrace,
  type SimulationState,
} from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { ipToMulticastMac } from '../../src/utils/multicastMac';
import { IgmpProcessor } from '../../src/layers/l3-network/IgmpProcessor';
import { accessVlanOf, labelOf, sendKeeping, simChallenge } from './simChallengeKit';

export const MULTICAST_GROUP = '224.1.2.3';
export const MULTICAST_MAC = ipToMulticastMac(MULTICAST_GROUP);
export const MULTICAST_PORT = 7000;
export const MULTICAST_SWITCH = 'switch-1';
const SENDER = { id: 'sender', ip: '10.0.10.1' } as const;
/** The send traces one datagram to each receiver in the sender's VLAN. */
export const VLAN_10_RECEIVERS = ['receiver-a', 'receiver-b'] as const;

let packetSequence = 0;

/** The lesson's datagram: UDP to the group, traced towards one receiver. */
export function multicastPacket(
  srcNodeId: string,
  dstNodeId: string,
  srcIp: string,
): InFlightPacket {
  packetSequence += 1;
  return {
    id: `mcast-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:00',
      dstMac: MULTICAST_MAC,
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp: MULTICAST_GROUP,
        ttl: 64,
        protocol: 17,
        payload: {
          layer: 'L4',
          srcPort: 5000,
          dstPort: MULTICAST_PORT,
          checksum: 0,
          payload: { layer: 'raw', data: 'multicast-demo' },
        },
      },
    },
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/** A receiver's place on the switch. */
export interface MulticastReceiver {
  readonly id: string;
  readonly portId: string;
  readonly vlanId: number;
}

/** A receiver with its own addresses, to send its IGMP messages from. */
export interface MulticastHost extends MulticastReceiver {
  readonly ip: string;
  readonly mac: string;
}

/** Where a host's IGMP messages are traced to: the switch floods them, and the Sender is in the VLAN. */
const IGMP_TRACED_TO = SENDER.id;
/** The all-routers group a Leave Group is sent to. */
export const ALL_ROUTERS = '224.0.0.2';
const IGMP_ID = /^igmp-/;

/** A host's IGMPv2 Membership Report (join) or Leave Group (leave) for the lesson's group. */
export function igmpPacket(host: MulticastHost, join: boolean): InFlightPacket {
  packetSequence += 1;
  const message = join
    ? IgmpProcessor.buildMembershipReport(host.ip, host.mac, MULTICAST_GROUP)
    : IgmpProcessor.buildLeaveGroup(host.ip, host.mac, MULTICAST_GROUP);
  return {
    ...message,
    id: `igmp-${Date.now()}-${packetSequence}`,
    srcNodeId: host.id,
    dstNodeId: IGMP_TRACED_TO,
    currentDeviceId: host.id,
    timestamp: Date.now(),
  };
}

/** Whether a trace is one of the lesson's IGMP messages rather than a group send. */
export function isIgmpTrace(trace: PacketTrace): boolean {
  return IGMP_ID.test(trace.packetId);
}

/** The lesson's buttons — send, join, leave — called by the page and by the tests alike. */
export function multicastLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset' | 'addJoinedGroup' | 'removeJoinedGroup'>,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
) {
  return {
    /** One datagram per VLAN-10 receiver, keeping the earlier traces and the snooping table. */
    send: () =>
      sendKeeping(engine, async () => {
        for (const dstId of VLAN_10_RECEIVERS) {
          await sendPacket(multicastPacket(SENDER.id, dstId, SENDER.ip));
        }
      }),
    /**
     * The IGMP message a join or leave sends, through the simulator (REQ-611):
     * a Membership Report to the group, or a Leave Group to 224.0.0.2. SW1's
     * snooping table changes by this message alone (REQ-636). Returns its
     * packet id, to wait for it on the diagram.
     */
    announce: async (host: MulticastHost, join: boolean): Promise<string> => {
      const packet = igmpPacket(host, join);
      await sendKeeping(engine, () => sendPacket(packet));
      return packet.id;
    },
    /** The host's own side of a join or leave: whether it takes the group's datagrams. */
    setMembership: (receiver: MulticastReceiver, join: boolean) => {
      if (join) {
        engine.addJoinedGroup(receiver.id, MULTICAST_GROUP);
      } else {
        engine.removeJoinedGroup(receiver.id, MULTICAST_GROUP);
      }
    },
  };
}

/** Whether the switch's snooping table lists `receiver`'s port for the lesson's group. */
export function portLearned(
  table: readonly MulticastTableEntry[],
  receiver: MulticastReceiver,
): boolean {
  return table.some(
    (entry) =>
      entry.vlanId === receiver.vlanId &&
      entry.multicastMac === MULTICAST_MAC &&
      entry.ports.includes(receiver.portId),
  );
}

/** What the engine did: every trace it kept, and the lesson's devices. */
export interface MulticastObservation {
  readonly traces: readonly PacketTrace[];
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function multicastObservation(
  state: SimulationState,
  topology: NetworkTopology,
): MulticastObservation {
  return { traces: state.traces, topology };
}

/** How the last send's datagram towards one receiver ended. */
interface Copy {
  readonly receiver: string;
  readonly packetId: string;
  readonly end: PacketHop;
  /** The switch port the copy went out of, if the switch sent it on. */
  readonly port: string | undefined;
}

/** The send number in the lesson's packet id (`mcast-<ms>-<n>`), or null for any other packet. */
function sendSequence(trace: PacketTrace): number | null {
  const match = /^mcast-\d+-(\d+)$/.exec(trace.packetId);
  return match ? Number(match[1]) : null;
}

/**
 * The last send's copies: the newest traces must be one datagram per VLAN-10
 * receiver, in order, sent back to back by one press. A link toggle re-sends
 * only the last packet (under a new id), so an older copy never combines with
 * a newer one for credit (X2).
 */
function lastCopies(observation: MulticastObservation): Copy[] | null {
  // A join or leave after the send is not a send: its IGMP message is passed over.
  const last = observation.traces
    .filter((trace) => !isIgmpTrace(trace))
    .slice(-VLAN_10_RECEIVERS.length);
  if (last.length !== VLAN_10_RECEIVERS.length) return null;
  const sequences = last.map(sendSequence);
  const first = sequences[0];
  if (
    first === null ||
    first === undefined ||
    sequences.some((n, at) => n !== first + at) ||
    last.some((trace, at) => trace.dstNodeId !== VLAN_10_RECEIVERS[at])
  ) {
    return null;
  }
  const copies = VLAN_10_RECEIVERS.map((receiver, at) => {
    const trace = last[at];
    const end = trace && packetEnd(trace);
    if (!trace || !end) return null;
    const port = trace.hops.find(
      (hop) => hop.nodeId === MULTICAST_SWITCH && hop.event === 'forward',
    )?.egressInterfaceName;
    return { receiver, packetId: trace.packetId, end, port };
  });
  return copies.every((copy) => copy !== null) ? (copies as Copy[]) : null;
}

/** The switch's port name that a host is plugged into. */
function portNameOf(topology: NetworkTopology, hostId: string): string | undefined {
  const edge = topology.edges.find((e) => e.source === hostId || e.target === hostId);
  const portId = edge?.source === hostId ? edge.targetHandle : edge?.sourceHandle;
  return topology.nodes
    .find((node) => node.id === MULTICAST_SWITCH)
    ?.data.ports?.find((port) => port.id === portId)?.name;
}

const deliveredCopy = (copy: Copy) => copy.end.event === 'deliver';
const stoppedBySwitch = (copy: Copy) =>
  copy.end.event === 'drop' && copy.end.nodeId === MULTICAST_SWITCH;

export function multicastChallenges(observation: MulticastObservation): Challenge[] {
  const { topology } = observation;
  const copies = lastCopies(observation);
  const nameOf = (nodeId: string) => labelOf(topology, nodeId);
  const switchName = nameOf(MULTICAST_SWITCH);

  const pruned =
    copies && copies.filter(deliveredCopy).length === 1 && copies.some(stoppedBySwitch);
  const allDelivered = copies?.every(deliveredCopy);
  const otherVlanPorts = topology.edges
    .flatMap((edge) => [edge.source, edge.target])
    .filter((id) => {
      const vlan = accessVlanOf(topology, id);
      return vlan !== undefined && vlan !== accessVlanOf(topology, SENDER.id);
    })
    .map(
      (id) =>
        `${portNameOf(topology, id) ?? ''} (${nameOf(id)}, VLAN ${accessVlanOf(topology, id)})`,
    );

  return [
    simChallenge({
      id: 'only-member',
      goal: {
        en: `Get the group traffic to just one of the two VLAN 10 receivers, with ${switchName} keeping the copy off the other one’s port.`,
        ja: `VLAN 10 の 2 台の受信者のうち 1 台だけにグループの通信を届け、もう 1 台のポートには ${switchName} がコピーを出さないようにしてください。`,
      },
      hint: {
        en: `${switchName} learns who wants the group from IGMP reports. Which ports does it send a group frame out of once it has learned some?`,
        ja: `${switchName} は IGMP の参加報告から、誰がグループを受け取りたいかを知ります。知ったあと、グループのフレームをどのポートに出すでしょうか？`,
      },
      placeholder: {
        en: 'With IGMP snooping, a switch sends a group frame only out of the ports that reported joining it.',
        ja: 'IGMP スヌーピングでは、スイッチはグループのフレームを、参加を報告したポートにだけ出します。',
      },
      facts: pruned ? copies : null,
      why: (sent) => {
        const got = sent.find(deliveredCopy)!;
        const kept = sent.find(stoppedBySwitch)!;
        const keptPort = portNameOf(topology, kept.receiver) ?? '';
        return {
          en: `Only ${nameOf(got.receiver)} had joined ${MULTICAST_GROUP}, so ${switchName} sent the frame for ${MULTICAST_MAC} out of ${got.port ?? ''} alone. ${switchName} never sent it out of ${keptPort} to ${nameOf(kept.receiver)} (no joined port in its snooping table: ${kept.end.reason ?? ''}). Without a snooping entry, the switch floods the frame to the whole VLAN and a host that did not join has to throw it away.`,
          ja: `${MULTICAST_GROUP} に参加していたのは ${nameOf(got.receiver)} だけなので、${switchName} は ${MULTICAST_MAC} あてのフレームを ${got.port ?? ''} にだけ出しました。${switchName} は ${keptPort}（${nameOf(kept.receiver)}）にはフレームを出しませんでした（スヌーピング表にそのポートの参加記録がない: ${kept.end.reason ?? ''}）。スヌーピングの記録がなければ、スイッチは VLAN 全体へ流し、参加していない機器が自分で捨てることになります。`,
        };
      },
    }),
    simChallenge({
      id: 'all-members',
      goal: {
        en: 'Get the group traffic to both VLAN 10 receivers, with no copy thrown away on the way.',
        ja: 'VLAN 10 の 2 台の受信者の両方にグループの通信を届け、途中で捨てられるコピーが 1 つもないようにしてください。',
      },
      hint: {
        en: 'A host keeps a group datagram only if it is a member of the group. What must each receiver do first?',
        ja: '機器がグループのデータグラムを受け取るのは、そのグループに参加しているときだけです。各受信者は先に何をしておく必要があるでしょうか？',
      },
      placeholder: {
        en: 'A group datagram is kept only by hosts that joined the group, and snooping sends it only to their ports.',
        ja: 'グループのデータグラムを受け取るのは参加した機器だけで、スヌーピングはその機器のポートにだけ送ります。',
      },
      facts: allDelivered ? copies : null,
      why: (sent) => {
        const ports = sent
          .map((copy) => `${copy.port ?? ''} (${nameOf(copy.receiver)})`)
          .join(', ');
        const others = otherVlanPorts.join(', ');
        return {
          en: `Both receivers had joined ${MULTICAST_GROUP}, so ${switchName} sent the frame out of ${ports} and each host kept it.${others ? ` It never went out of ${others}: snooping works inside one VLAN, and the frame came in on VLAN ${accessVlanOf(topology, SENDER.id)}.` : ''}`,
          ja: `2 台とも ${MULTICAST_GROUP} に参加していたので、${switchName} はフレームを ${ports} に出し、どちらの機器も受け取りました。${others ? `${others} には出ていません。スヌーピングは 1 つの VLAN の中で働き、フレームは VLAN ${accessVlanOf(topology, SENDER.id)} から入ってきたからです。` : ''}`,
        };
      },
    }),
  ];
}

// ── What one send did, per receiver (REQ-516) ─────────────────────────────────

/**
 * How the last send ended for one VLAN 10 receiver:
 * - `received`: delivered to it;
 * - `kept-off`: IGMP snooping — SW1 sent no copy out of its port (not a failure);
 * - `discarded`: the copy reached it and it threw it away, not being a member;
 * - `stopped`: anything else, at `stoppedAt`.
 */
export type ReceiverOutcomeKind = 'received' | 'kept-off' | 'discarded' | 'stopped';

export interface ReceiverOutcome {
  readonly receiver: string;
  readonly label: string;
  /** The SW1 port the receiver is plugged into. */
  readonly port: string;
  readonly kind: ReceiverOutcomeKind;
  readonly reason?: string;
  readonly stoppedAt: string;
  readonly packetId: string;
}

/** Each VLAN 10 receiver's outcome of the last send, or null before one (or after a lone re-send). */
export function lastSendOutcomes(observation: MulticastObservation): ReceiverOutcome[] | null {
  const copies = lastCopies(observation);
  if (!copies) return null;
  const { topology } = observation;
  return copies.map((copy) => {
    const kind: ReceiverOutcomeKind =
      copy.end.event === 'deliver'
        ? 'received'
        : stoppedBySwitch(copy) && copy.end.reason === 'no-egress-in-vlan'
          ? 'kept-off'
          : copy.end.nodeId === copy.receiver && copy.end.reason === 'not-group-member'
            ? 'discarded'
            : 'stopped';
    return {
      receiver: copy.receiver,
      label: labelOf(topology, copy.receiver),
      port: portNameOf(topology, copy.receiver) ?? '',
      kind,
      ...(kind === 'received' || copy.end.reason === undefined ? {} : { reason: copy.end.reason }),
      stoppedAt: labelOf(topology, copy.end.nodeId),
      packetId: copy.packetId,
    };
  });
}

/** The trace the diagram should show after a send: a delivered copy's, if there is one. */
export function traceToShow(outcomes: readonly ReceiverOutcome[] | null): string | null {
  return outcomes?.find((o) => o.kind === 'received')?.packetId ?? null;
}

const shortName = (outcome: ReceiverOutcome) => outcome.label.replace(/^Receiver-/, '');

/** The RESULT card: who got the send, never "dropped" for what snooping kept off. */
export function multicastResult(outcomes: readonly ReceiverOutcome[] | null): Bilingual {
  if (!outcomes) return { en: 'not sent', ja: '未送信' };
  const got = outcomes.filter((o) => o.kind === 'received').map(shortName);
  if (got.length === 0) return { en: 'none received', ja: '受信なし' };
  return { en: `${got.join(', ')} received`, ja: `${got.join(', ')} が受信` };
}

/** One receiver's outcome as a sentence, for the panel. */
export function multicastOutcomeLine(outcome: ReceiverOutcome): Bilingual {
  const { label, port, reason } = outcome;
  switch (outcome.kind) {
    case 'received':
      return {
        en: `${label}: received (SW1 sent it out of ${port})`,
        ja: `${label}: 受信（SW1 が ${port} から出した）`,
      };
    case 'kept-off':
      return {
        en: `${label}: not sent: SW1 kept it off ${port} (IGMP snooping: no member on that port, ${reason ?? ''})`,
        ja: `${label}: 送られず: SW1 は ${port} に出さなかった（IGMP スヌーピング: そのポートに参加者なし、${reason ?? ''}）`,
      };
    case 'discarded':
      return {
        en: `${label}: reached, thrown away: not a member of ${MULTICAST_GROUP} (SW1 flooded it out of ${port}, ${reason ?? ''})`,
        ja: `${label}: 届いたが捨てた: ${MULTICAST_GROUP} に参加していない（SW1 が ${port} にも流した、${reason ?? ''}）`,
      };
    default:
      return {
        en: `${label}: stopped at ${outcome.stoppedAt} (${reason ?? ''})`,
        ja: `${label}: ${outcome.stoppedAt} で止まった（${reason ?? ''}）`,
      };
  }
}

const NOTE_WORDS: Record<ReceiverOutcomeKind, Bilingual> = {
  received: { en: '✓ received', ja: '✓ 受信' },
  'kept-off': { en: 'kept off by snooping', ja: 'スヌーピングで出さず' },
  discarded: { en: 'thrown away: not a member', ja: '不参加なので捨てた' },
  stopped: { en: 'stopped', ja: '止まった' },
};

/**
 * Under each host: the SW1 port it is plugged into and that port's VLAN, so the
 * port names the text uses are on the picture; under each receiver, after a
 * send, how that send ended for it (REQ-516, REQ-517).
 */
export function multicastDiagramNotes(
  topology: NetworkTopology,
  outcomes: readonly ReceiverOutcome[] | null,
  locale: 'en' | 'ja',
): DiagramNote[] {
  const notes: DiagramNote[] = [];
  for (const node of topology.nodes) {
    if (node.id === MULTICAST_SWITCH) continue;
    const port = portNameOf(topology, node.id);
    if (port === undefined) continue;
    const lines = [
      `${labelOf(topology, MULTICAST_SWITCH)} ${port} · VLAN ${accessVlanOf(topology, node.id) ?? 1}`,
    ];
    const outcome = outcomes?.find((o) => o.receiver === node.id);
    if (outcome) lines.push(NOTE_WORDS[outcome.kind][locale]);
    notes.push({ nodeId: node.id, place: 'below', text: lines.join('\n') });
  }
  return notes;
}
