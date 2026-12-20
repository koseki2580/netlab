/**
 * The HA lesson's LACP bundle, po1 (REQ-771): two member links between the
 * access switch and the server, and the member each of two flows is hashed
 * onto. A flow keeps its member while that member is up, so its packets stay
 * in order; when a member fails, the flows on it move to the members left.
 */
import { PortChannel } from '../../src/layers/l2-datalink/PortChannel';
import { buildAckPacket } from '../../src/layers/l4-transport/tcpPacketBuilder';
import type { InFlightPacket } from '../../src/types/packets';
import type { FlowKey } from '../../src/utils/hashFlow';
import type { Bilingual } from '../components/LessonChallenges';

export const LACP_MEMBERS = ['fa0/1', 'fa0/2'] as const;
export type LacpMember = (typeof LACP_MEMBERS)[number];

export interface LacpFlow {
  readonly id: 'A' | 'B';
  readonly key: FlowKey;
}

/** Two replies from the server's web port to two client ports of the gateway. */
export const LACP_FLOWS: readonly LacpFlow[] = [
  {
    id: 'A',
    key: { srcIp: '10.10.0.20', dstIp: '10.10.0.1', protocol: 6, srcPort: 443, dstPort: 51514 },
  },
  {
    id: 'B',
    key: { srcIp: '10.10.0.20', dstIp: '10.10.0.1', protocol: 6, srcPort: 443, dstPort: 51516 },
  },
];

export interface LacpBundle {
  /** Each member and whether it is up. */
  readonly members: readonly { readonly id: LacpMember; readonly up: boolean }[];
  /** The member each flow uses now. */
  readonly flows: readonly { readonly id: LacpFlow['id']; readonly member: string }[];
}

/** The bundle with `fa0/1` failed or not. */
export function lacpBundle(fa01Down: boolean): LacpBundle {
  const active = LACP_MEMBERS.filter((member) => !(fa01Down && member === 'fa0/1'));
  const channel = new PortChannel({ id: 'po1', activeMemberPortIds: active });
  return {
    members: LACP_MEMBERS.map((id) => ({ id, up: active.includes(id) })),
    flows: LACP_FLOWS.map((flow) => ({
      id: flow.id,
      member: channel.selectMember(flow.key).memberPortId,
    })),
  };
}

/** A member as a choice's id: `fa0/1` is `fa0-1`. */
export const memberChoice = (member: string): string => member.replace('/', '-');

const memberOf = (bundle: LacpBundle, flow: LacpFlow['id']): string =>
  bundle.flows.find((item) => item.id === flow)!.member;

/** The member each flow is hashed onto with both members up, as a choice's id (REQ-794). */
export function lacpHashAnswers(): Record<LacpFlow['id'], string> {
  const bundle = lacpBundle(false);
  return { A: memberChoice(memberOf(bundle, 'A')), B: memberChoice(memberOf(bundle, 'B')) };
}

/** Where flow A goes once fa0/1 has failed, as a choice's id. */
export function lacpFailAnswer(): string {
  return memberChoice(memberOf(lacpBundle(true), 'A'));
}

const flowPort = (flow: LacpFlow['id']) => LACP_FLOWS.find((item) => item.id === flow)!.key.dstPort;

/** Why each flow is on its member. */
export function lacpHashWhy(): Bilingual {
  const bundle = lacpBundle(false);
  const [a, b] = [memberOf(bundle, 'A'), memberOf(bundle, 'B')];
  return {
    en: `The server sends both replies, so its end of po1 picks the member: it hashes each flow’s addresses, protocol and ports and takes the member the hash points to among those up. A and B differ only in the client port, ${flowPort('A')} and ${flowPort('B')}, and that gives a different hash: flow A on ${a}, flow B on ${b}. Every packet of a flow hashes the same, so a flow stays on its member and its packets stay in order.`,
    ja: `2 つの応答を送るのはサーバなので、po1 のサーバ側がメンバを選びます。通信ごとにアドレス、プロトコル、ポート番号のハッシュを計算し、稼働中のメンバのうちハッシュが指す 1 本を使います。A と B の違いはクライアント側のポート番号 ${flowPort('A')} と ${flowPort('B')} だけですが、それでハッシュが変わり、通信 A は ${a}、通信 B は ${b} に乗ります。1 つの通信のパケットはどれも同じハッシュになるので、通信はそのメンバから動かず、パケットの順番も入れ替わりません。`,
  };
}

/** What failing fa0/1 did to the two flows. */
export function lacpFailWhy(): Bilingual {
  const before = lacpBundle(false);
  const after = lacpBundle(true);
  const a = memberOf(after, 'A');
  const b = memberOf(after, 'B');
  const bStayed = memberOf(before, 'B') === b;
  return {
    en: `LACP took fa0/1 out of po1, and the hash now chooses among the members left: only ${a}. Flow A moved to ${a}; ${bStayed ? `flow B was on ${b} already and did not move` : `flow B moved to ${b}`}. po1 stays up with one member: the server is still reachable, with half the links.`,
    ja: `LACP は fa0/1 を po1 から外し、ハッシュは残ったメンバ ${a} だけから選びます。通信 A は ${a} へ移り、${bStayed ? `通信 B は元から ${b} にいたので動きません` : `通信 B は ${b} へ移ります`}。po1 はつながったままで、リンクは半分になりましたがサーバには届きます。`,
  };
}

/**
 * One segment of a flow, as the lesson sends it through the simulation engine
 * (REQ-800): from the server's port 443 to the gateway's client port, to the
 * router that answers for 10.10.0.1 now. `sequence` tells apart two sends of
 * the same flow.
 */
export function lacpFlowPacket(
  flow: LacpFlow['id'],
  gateway: string,
  sequence: number,
): InFlightPacket {
  const { key } = LACP_FLOWS.find((item) => item.id === flow)!;
  return buildAckPacket({
    srcNodeId: 'server',
    dstNodeId: gateway,
    srcIp: key.srcIp,
    dstIp: key.dstIp,
    srcPort: key.srcPort!,
    dstPort: key.dstPort!,
    seq: 1,
    ack: 1,
    idSalt: `lacp-${flow}-${sequence}`,
  });
}
