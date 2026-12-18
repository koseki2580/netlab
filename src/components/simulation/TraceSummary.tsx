import { memo } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useSimulation } from '../../simulation/SimulationContext';
import { useNetlabContext } from '../NetlabContext';
import { usePacketReach } from './usePacketReach';

const STATUS_META = {
  delivered: { labelKey: 'simulation.summary.delivered', color: 'var(--netlab-accent-green)' },
  dropped: { labelKey: 'simulation.summary.dropped', color: 'var(--netlab-accent-red)' },
  'in-flight': { labelKey: 'simulation.summary.inProgress', color: 'var(--netlab-text-secondary)' },
} as const;

export interface TraceSummaryProps {
  /**
   * While the whole journey travels on the diagram, count only the hops the
   * packet has got to and say it is in progress until it rests (REQ-747).
   */
  readonly holdUnreached?: boolean;
}

export const TraceSummary = memo(function TraceSummary({
  holdUnreached = false,
}: TraceSummaryProps = {}) {
  const { t } = useI18n();
  const { topology } = useNetlabContext();
  const { state } = useSimulation();
  const reach = usePacketReach(holdUnreached);
  const whole = state.traces.find((item) => item.packetId === state.currentTraceId);
  const trace =
    whole && reach !== null
      ? {
          ...whole,
          hops: whole.hops.filter((hop) => hop.step <= reach),
          status: 'in-flight' as const,
        }
      : whole;

  if (!trace) {
    return null;
  }

  const dstNode = topology.nodes.find((node) => node.id === trace.dstNodeId);
  const dstLabel = dstNode?.data.label ?? trace.dstNodeId;
  // The address the packet actually went to, as the last hop saw it (after any
  // translation). Preferring the node's configured IPv4 summarised the IPv6
  // lesson's echo to a dual-stack server as an IPv4 packet.
  const dstIp =
    trace.hops[trace.hops.length - 1]?.dstIp ?? dstNode?.data.ip ?? t('simulation.summary.unknown');
  // A multicast packet (224.0.0.0/4, ff00::/8) is addressed to its group, not to
  // the receiver its trace happens to end at: show only the group address.
  const isMulticast = /^(22[4-9]|23\d)\.|^ff/i.test(dstIp);
  const status = STATUS_META[trace.status] ?? STATUS_META['in-flight'];

  return (
    <div
      data-testid="trace-summary"
      style={{
        background: 'var(--netlab-bg-panel)',
        border: '1px solid var(--netlab-border-subtle)',
        borderRadius: 8,
        padding: '12px 14px',
        color: 'var(--netlab-text-primary)',
        fontFamily: 'monospace',
      }}
    >
      <div
        style={{
          color: 'var(--netlab-text-muted)',
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          marginBottom: 10,
        }}
      >
        {t('simulation.summary.heading')}
      </div>

      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12 }}
      >
        <span style={{ color: 'var(--netlab-text-secondary)' }}>
          {t('simulation.summary.hops')}{' '}
          <span style={{ color: 'var(--netlab-text-primary)', fontWeight: 'bold' }}>
            {trace.hops.length}
          </span>
        </span>
        <span style={{ color: 'var(--netlab-text-secondary)' }}>
          {t('simulation.summary.status')}{' '}
          <span
            style={{
              color: status.color,
              fontWeight: 'bold',
              textTransform: 'uppercase',
              letterSpacing: 0.4,
            }}
          >
            {t(status.labelKey)}
          </span>
        </span>
      </div>

      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
        {t('simulation.summary.dst')}{' '}
        {isMulticast ? (
          <span style={{ color: 'var(--netlab-text-primary)', fontWeight: 'bold' }}>{dstIp}</span>
        ) : (
          <>
            <span style={{ color: 'var(--netlab-text-primary)', fontWeight: 'bold' }}>
              {dstLabel}
            </span>{' '}
            <span style={{ color: 'var(--netlab-text-muted)' }}>({dstIp})</span>
          </>
        )}
      </div>
    </div>
  );
});
