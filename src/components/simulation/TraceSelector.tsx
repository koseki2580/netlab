import { useContext } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useSimulation } from '../../simulation/SimulationContext';
import { usePlayback } from './playback';
import type { PacketTrace } from '../../types/simulation';
import type { NetworkTopology } from '../../types/topology';
import { NetlabContext } from '../NetlabContext';

function shortId(value: string): string {
  return value.length > 8 ? value.slice(0, 8) : value;
}

/**
 * Name a trace by its order and its endpoints — "1. Client → Server" — the way
 * the learner sent it. A hash ("#a944f7b8") names nothing a learner can see,
 * and the same flow got a different one on each tab. One numbering style for
 * every flow (TC-2260): circled digits ran out after ⑩ and the list switched style.
 * A flow dropped on the way has no hop at its destination, so the topology
 * names it rather than its node id (TC-3080).
 */
function traceName(trace: PacketTrace, index: number, topology?: NetworkTopology): string {
  const order = `${index + 1}.`;
  const labelOf = (nodeId: string) =>
    trace.hops.find((hop) => hop.nodeId === nodeId)?.nodeLabel ??
    topology?.nodes.find((node) => node.id === nodeId)?.data.label ??
    nodeId;
  const route = `${labelOf(trace.srcNodeId)} → ${labelOf(trace.dstNodeId)}`;
  return trace.label ? `${order} ${route} · ${trace.label}` : `${order} ${route}`;
}

export function TraceSelector() {
  const { t } = useI18n();
  const { state } = useSimulation();
  const playback = usePlayback();
  const topology = useContext(NetlabContext)?.topology;
  const { traces, currentTraceId } = state;

  if (traces.length < 2) {
    return null;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        style={{
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-muted)',
        }}
      >
        {t('simulation.traces.heading')}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {traces.map((trace, index) => {
          const active = trace.packetId === currentTraceId;
          return (
            <button
              key={trace.packetId}
              type="button"
              aria-pressed={active}
              className="netlab-focus-ring"
              onClick={() => playback.selectTrace(trace.packetId)}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: `1px solid ${active ? 'var(--netlab-accent-blue)' : 'var(--netlab-border-subtle)'}`,
                background: active ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
                color: active ? 'var(--netlab-text-primary)' : 'var(--netlab-text-secondary)',
                cursor: 'pointer',
                fontSize: 11,
                fontFamily: 'monospace',
              }}
              title={
                trace.sessionId ? `session ${trace.sessionId}` : `trace ${shortId(trace.packetId)}`
              }
              data-testid="trace-selector-chip"
            >
              {traceName(trace, index, topology)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
