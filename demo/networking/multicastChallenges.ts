/**
 * Challenges for the multicast snooping lesson (REQ-449): reached by what the
 * simulation engine did with the learner's last send — where each copy of the
 * group datagram went, and where it stopped — not by a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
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

/** The lesson's buttons — send, join, leave — called by the page and by the tests alike. */
export function multicastLessonActions(
  engine: Pick<
    SimulationEngine,
    | 'clear'
    | 'reset'
    | 'addMulticastMembership'
    | 'removeMulticastMembership'
    | 'addJoinedGroup'
    | 'removeJoinedGroup'
  >,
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
    /** The IGMP report or leave: the switch's snooping entry and the host's own membership. */
    setMembership: (receiver: MulticastReceiver, join: boolean) => {
      if (join) {
        engine.addMulticastMembership(
          MULTICAST_SWITCH,
          receiver.vlanId,
          MULTICAST_MAC,
          receiver.portId,
        );
        engine.addJoinedGroup(receiver.id, MULTICAST_GROUP);
      } else {
        engine.removeMulticastMembership(
          MULTICAST_SWITCH,
          receiver.vlanId,
          MULTICAST_MAC,
          receiver.portId,
        );
        engine.removeJoinedGroup(receiver.id, MULTICAST_GROUP);
      }
    },
  };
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
  const last = observation.traces.slice(-VLAN_10_RECEIVERS.length);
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
    return { receiver, end, port };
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
