import { memo, type ComponentType } from 'react';
import { useI18n } from '../../../i18n/useI18n';
import type { SimulationContextValue } from '../../../simulation/SimulationContext';
import type { NetlabNode, NetworkTopology, TopologySnapshot } from '../../../types/topology';
import { usePacketReachOf } from '../../simulation/usePacketReach';
import type { NodeTabProps } from './registry';

export interface NodeTabsProps {
  /** The active tab's component, from `DP_TABS`. */
  Tab: ComponentType<NodeTabProps>;
  node: NetlabNode;
  nodeId: string;
  canEdit: boolean;
  topology: NetworkTopology;
  updateSnapshot: (update: (snapshot: TopologySnapshot) => TopologySnapshot) => void;
  simCtx: SimulationContextValue | null;
  /**
   * Keep what the device learned back while the travelling packet has not yet
   * made its last visit of the journey to it (REQ-781). Default `false`.
   */
  holdUnreached?: boolean;
}

/**
 * Whether the device's learned state is kept back: the journey on screen is
 * travelling, `reach` is how far it has got, and the device is visited later.
 */
function heldBack(
  state: SimulationContextValue['state'] | undefined,
  reach: number | null,
  nodeId: string,
): boolean {
  if (reach === null || !state) return false;
  const trace = state.traces.find((candidate) => candidate.packetId === state.currentTraceId);
  const visits = trace?.hops.filter((hop) => hop.nodeId === nodeId) ?? [];
  const last = visits[visits.length - 1];
  return last !== undefined && last.step > reach;
}

/** Draws the open device tab from what the simulation knows about the device. */
export const NodeTabs = memo(function NodeTabs({
  Tab,
  node,
  nodeId,
  canEdit,
  topology,
  updateSnapshot,
  simCtx,
  holdUnreached = false,
}: NodeTabsProps): JSX.Element | null {
  const { t } = useI18n();
  const reach = usePacketReachOf(simCtx?.state ?? null, holdUnreached);
  const data = node.data;
  if (heldBack(simCtx?.state, reach, nodeId)) {
    return (
      <div
        data-testid="node-panel-held"
        role="status"
        style={{ color: 'var(--netlab-text-secondary)', lineHeight: 1.5 }}
      >
        {t('simulation.nodeDetail.heldUntilReached', { device: data.label })}
      </div>
    );
  }
  const role = data.role;
  const leaseState = simCtx?.getDhcpLeaseState(nodeId) ?? null;
  const runtimeIp = simCtx?.engine.getRuntimeNodeIp(nodeId) ?? leaseState?.assignedIp ?? undefined;

  return (
    <Tab
      node={node}
      nodeId={nodeId}
      data={data}
      role={role}
      canEdit={canEdit}
      topology={topology}
      updateSnapshot={updateSnapshot}
      {...(runtimeIp !== undefined ? { runtimeIp } : {})}
      leaseState={leaseState}
      dnsCache={simCtx?.getDnsCache(nodeId) ?? null}
      udpBindings={simCtx?.engine.getUdpBindings(nodeId) ?? null}
      multicastTableSnapshot={
        role === 'switch' ? (simCtx?.engine.getMulticastTableSnapshot(nodeId) ?? []) : []
      }
      igmpMemberships={
        role === 'router' ? (simCtx?.engine.getIgmpMembershipSnapshot(nodeId) ?? []) : []
      }
      joinedGroups={
        role === 'client' || role === 'server' ? (simCtx?.engine.getJoinedGroups(nodeId) ?? []) : []
      }
      hasSimulation={Boolean(simCtx)}
      snapshot={{ nodes: topology.nodes, edges: topology.edges, areas: topology.areas }}
      updateSelectedNode={(updater) =>
        updateSnapshot((current) => ({
          ...current,
          nodes: current.nodes.map((candidate) =>
            candidate.id === nodeId ? updater(candidate) : candidate,
          ),
        }))
      }
    />
  );
});
