/**
 * The HA lesson's LACP bundle, po1 (REQ-771): two member links between the
 * access switch and the server, and the member each of two flows is hashed
 * onto. A flow keeps its member while that member is up, so its packets stay
 * in order; when a member fails, the flows on it move to the members left.
 */
import { PortChannel } from '../../src/layers/l2-datalink/PortChannel';
import type { FlowKey } from '../../src/utils/hashFlow';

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
