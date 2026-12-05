/**
 * Challenges for the firewall lesson (REQ-449): goals reached by sending, each
 * checked against what the simulation engine did on the learner's last send —
 * the ACL decision on its trace and the firewall's connection table — not
 * against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { AclRule, ConnTrackEntry } from '../../src/types/acl';
import type { InFlightPacket } from '../../src/types/packets';
import {
  packetEnd,
  type PacketHop,
  type PacketTrace,
  type SimulationState,
} from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

let packetSequence = 0;

function makePacket(
  prefix: string,
  srcNodeId: string,
  dstNodeId: string,
  srcIp: string,
  dstIp: string,
  srcPort: number,
  dstPort: number,
  /** A server's answer to a SYN is a SYN-ACK; the client's own sends open a connection. */
  reply = false,
): InFlightPacket {
  packetSequence += 1;
  return {
    id: `${prefix}-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort,
          dstPort,
          seq: 0,
          ack: 0,
          flags: { syn: true, ack: reply, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: reply ? '' : 'acl demo' },
        },
      },
    },
  };
}

/**
 * The Client's two connections: from which of its ports to which of the
 * Server's. A reply goes the other way, from the server port to the client port.
 */
export const ACL_CONNECTIONS = {
  http: { clientPort: 40000, serverPort: 80 },
  ssh: { clientPort: 41000, serverPort: 22 },
} as const;
export type AclConnection = keyof typeof ACL_CONNECTIONS;

/** The lesson's send buttons, called by the page and by the tests alike. */
export function aclLessonActions(sendPacket: (packet: InFlightPacket) => Promise<unknown>) {
  const open = (connection: AclConnection) => {
    const { clientPort, serverPort } = ACL_CONNECTIONS[connection];
    return sendPacket(
      makePacket(
        `acl-${connection}`,
        'client-1',
        'server-1',
        '10.0.1.10',
        '203.0.113.50',
        clientPort,
        serverPort,
      ),
    );
  };
  return {
    sendHttp: () => open('http'),
    sendSsh: () => open('ssh'),
    /** The Server's SYN-ACK on one of the two connections, coming in on eth1. */
    sendReturn: (connection: AclConnection) => {
      const { clientPort, serverPort } = ACL_CONNECTIONS[connection];
      return sendPacket(
        makePacket(
          'acl-return',
          'server-1',
          'client-1',
          '203.0.113.50',
          '10.0.1.10',
          serverPort,
          clientPort,
          true,
        ),
      );
    },
  };
}

/** What the engine did: the trace on screen, the connections the firewall tracks, the rules it read. */
export interface AclObservation {
  readonly trace: PacketTrace | null;
  readonly connections: readonly ConnTrackEntry[];
  readonly topology: NetworkTopology;
}

export function aclObservation(state: SimulationState, topology: NetworkTopology): AclObservation {
  return {
    trace: currentTrace(state),
    connections: state.connTrackTables.flatMap((table) => table.entries),
    topology,
  };
}

/** The inbound rules of the interface an ACL decision was made on. */
function rulesAt(topology: NetworkTopology, hop: PacketHop): readonly AclRule[] {
  const node = topology.nodes.find((candidate) => candidate.id === hop.nodeId);
  const iface = node?.data.interfaces?.find(
    (candidate) => candidate.id === hop.aclMatch?.interfaceId,
  );
  return iface?.inboundAcl ?? [];
}

const describeRule = (rule: AclRule) =>
  `${rule.id} (${rule.action}${rule.dstPort !== undefined ? `, port ${rule.dstPort}` : ''})`;
const describeRuleJa = (rule: AclRule) =>
  `${rule.id}（${rule.action}${rule.dstPort !== undefined ? `、ポート ${rule.dstPort}` : ''}）`;

/**
 * A delivered packet let in by the connection table, on an interface whose
 * rules permit nothing: the session the client opened, not a rule.
 */
function returnThroughFacts(observation: AclObservation) {
  const { trace, topology } = observation;
  if (trace?.status !== 'delivered') return null;
  const hop = trace.hops.find((candidate) => candidate.aclMatch?.byConnTrack);
  if (!hop?.aclMatch || hop.aclMatch.action !== 'permit') return null;
  const rules = rulesAt(topology, hop);
  if (rules.some((rule) => rule.action === 'permit')) return null;
  const session = observation.connections.find(
    (entry) =>
      entry.srcIp === hop.dstIp &&
      entry.dstIp === hop.srcIp &&
      entry.srcPort === hop.dstPort &&
      entry.dstPort === hop.srcPort,
  );
  return session ? { hop, rules, session, firewall: labelOf(topology, hop.nodeId) } : null;
}

/** A packet the firewall dropped with no rule matching it: the default policy. */
function defaultDenyFacts(observation: AclObservation) {
  const { trace, topology } = observation;
  if (!trace) return null;
  const end = packetEnd(trace);
  if (end?.event !== 'drop' || !end.aclMatch || end.aclMatch.action !== 'deny') return null;
  if (end.aclMatch.matchedRule) return null;
  return { hop: end, rules: rulesAt(topology, end), firewall: labelOf(topology, end.nodeId) };
}

export function aclChallenges(observation: AclObservation): Challenge[] {
  return [
    simChallenge({
      id: 'return-through',
      goal: {
        en: 'Get a packet from the Server through eth1 to the Client, although eth1 has no rule that permits it.',
        ja: 'eth1 には許可するルールが 1 つもないのに、Server からのパケットが eth1 を通って Client に届くようにしてください。',
      },
      hint: {
        en: 'A stateful firewall lets some packets in without reading the rules. Which ones, and what has to have got through first, from which port?',
        ja: '状態を追跡するファイアウォールは、ルールを見ずに通すパケットがあります。それはどんなパケットで、先にどのポートからの何が通っている必要があるでしょうか？',
      },
      placeholder: {
        en: 'A stateful firewall lets in the replies of a connection someone inside opened, whatever the outside interface’s rules say.',
        ja: '状態を追跡するファイアウォールは、中から始めた接続の返事なら、外側のインタフェースのルールにかかわらず通します。',
      },
      facts: returnThroughFacts(observation),
      why: ({ hop, rules, session, firewall }) => ({
        en: `${firewall}’s ${hop.aclMatch!.interfaceName} has only ${rules.map(describeRule).join(', ')}, yet the Server’s answer ${hop.srcIp}:${hop.srcPort} → ${hop.dstIp}:${hop.dstPort} came in. When the Client’s first packet, ${session.srcIp}:${session.srcPort} → ${session.dstIp}:${session.dstPort}, was permitted on the way out, ${firewall} wrote that connection into its connection table. This answer has the same addresses and ports, swapped, so the firewall let it through without reading the rules, and the connection is now marked ${session.state}: packets have gone both ways (conntrack’s ESTABLISHED state). A reply on a connection that was never let out — SSH’s, say — has no line in the table and is denied.`,
        ja: `${firewall} の ${hop.aclMatch!.interfaceName} には ${rules.map(describeRuleJa).join('、')}しかないのに、Server の返事 ${hop.srcIp}:${hop.srcPort} → ${hop.dstIp}:${hop.dstPort} は入れました。Client の最初のパケット ${session.srcIp}:${session.srcPort} → ${session.dstIp}:${session.dstPort} が外向きに許可されたとき、${firewall} はその接続を接続表に書き込みました。この返事は、送り主と宛先の住所とポートを入れ替えると同じ組なので、ファイアウォールはルールを見ずに通しました。行きと帰りの両方が通ったので、接続はいま ${session.state}（conntrack の ESTABLISHED 状態）になっています。外へ通らなかった接続（たとえば SSH）の返事は、表に行がないので拒否されます。`,
      }),
    }),
    simChallenge({
      id: 'default-deny',
      goal: {
        en: 'Make R-FW refuse a packet that no rule says to deny.',
        ja: 'このパケットを名指しで拒否するルールはないのに、R-FW がそのパケットを拒否するようにしてください。',
      },
      hint: {
        en: 'What happens to a packet that matches none of an interface’s rules?',
        ja: 'インタフェースのどのルールにも一致しないパケットは、どうなるでしょうか？',
      },
      placeholder: {
        en: 'A packet that matches none of the rules is not let through: the default policy denies it.',
        ja: 'どのルールにも一致しないパケットは通されません。既定のポリシーで拒否されます。',
      },
      facts: defaultDenyFacts(observation),
      why: ({ hop, rules, firewall }) => ({
        en: `The packet to port ${hop.dstPort} came in on ${firewall}’s ${hop.aclMatch!.interfaceName}. The firewall checked its rules in order — ${rules.map(describeRule).join(', ')} — and none matched, so the default policy denied it. No rule names port ${hop.dstPort}: what is not permitted is refused.`,
        ja: `ポート ${hop.dstPort} あてのパケットが ${firewall} の ${hop.aclMatch!.interfaceName} に入ってきました。ファイアウォールはルールを順に照らし合わせましたが（${rules.map(describeRuleJa).join('、')}）、どれにも一致しなかったので、既定のポリシーで拒否しました。ポート ${hop.dstPort} を名指しするルールはありません。許可されていないものは拒否されるのです。`,
      }),
    }),
  ];
}
