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
          flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: 'acl demo' },
        },
      },
    },
  };
}

/** The lesson's three send buttons, called by the page and by the tests alike. */
export function aclLessonActions(sendPacket: (packet: InFlightPacket) => Promise<unknown>) {
  return {
    sendHttp: () =>
      sendPacket(
        makePacket('acl-http', 'client-1', 'server-1', '10.0.1.10', '203.0.113.50', 40000, 80),
      ),
    sendSsh: () =>
      sendPacket(
        makePacket('acl-ssh', 'client-1', 'server-1', '10.0.1.10', '203.0.113.50', 41000, 22),
      ),
    sendReturn: () =>
      sendPacket(
        makePacket('acl-return', 'server-1', 'client-1', '203.0.113.50', '10.0.1.10', 80, 40000),
      ),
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
        en: 'A stateful firewall lets some packets in without reading the rules. Which ones, and what has to happen first?',
        ja: '状態を追跡するファイアウォールは、ルールを見ずに通すパケットがあります。それはどんなパケットで、先に何が起きている必要があるでしょうか？',
      },
      placeholder: {
        en: 'A stateful firewall lets in the replies of a connection someone inside opened, whatever the outside interface’s rules say.',
        ja: '状態を追跡するファイアウォールは、中から始めた接続の返事なら、外側のインタフェースのルールにかかわらず通します。',
      },
      facts: returnThroughFacts(observation),
      why: ({ hop, rules, session, firewall }) => ({
        en: `${firewall}’s ${hop.aclMatch!.interfaceName} has only ${rules.map(describeRule).join(', ')}, yet ${hop.srcIp}:${hop.srcPort} → ${hop.dstIp}:${hop.dstPort} came in. It matched a connection the Client had opened, ${session.srcIp}:${session.srcPort} → ${session.dstIp}:${session.dstPort} (${session.state}), so the firewall let it through without reading the rules. Without that connection, the same packet is denied.`,
        ja: `${firewall} の ${hop.aclMatch!.interfaceName} には ${rules.map(describeRuleJa).join('、')} しかないのに、${hop.srcIp}:${hop.srcPort} → ${hop.dstIp}:${hop.dstPort} は入れました。Client が始めた接続 ${session.srcIp}:${session.srcPort} → ${session.dstIp}:${session.dstPort}（${session.state}）の返事だったので、ファイアウォールはルールを見ずに通したのです。その接続がなければ、同じパケットは拒否されます。`,
      }),
    }),
    simChallenge({
      id: 'default-deny',
      goal: {
        en: 'Make R-FW refuse a packet that no rule says to deny.',
        ja: '拒否するルールがどこにもないのに、R-FW がパケットを拒否するようにしてください。',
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
