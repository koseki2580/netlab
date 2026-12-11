import type { TranslatorFn } from '../../i18n/types';
import { isNeighborLookupHop, packetEnd, type PacketTrace } from '../../types/simulation';

/** Phone-width rules the shared controls need and inline styles cannot say. */
export const NARROW_CSS =
  '@media (max-width:640px){.netlab-tap{min-width:44px;min-height:44px}.netlab-wide{display:none}.netlab-grow{overflow:visible!important;flex:none!important}.netlab-grow-box{overflow-y:auto}.netlab-bar{flex-shrink:1!important;min-height:min-content!important}}';

const EVENT_WORD_KEYS: Record<string, string> = {
  create: 'simulation.event.create',
  forward: 'simulation.event.forward',
  deliver: 'simulation.event.deliver',
  drop: 'simulation.event.drop',
  'arp-request': 'simulation.event.arpRequest',
  'arp-reply': 'simulation.event.arpReply',
  'ndp-solicit': 'simulation.event.ndpSolicit',
  'ndp-advert': 'simulation.event.ndpAdvert',
};

/** An event code in the reader's words; a code with no word stays as it is. */
export function eventWord(event: string, t: TranslatorFn): string {
  const key = EVENT_WORD_KEYS[event];
  return key ? t(key) : event;
}

/** "Step 3 of 10: Router (ARP request)" — where the packet is right now. */
export function hopReadout(trace: PacketTrace, step: number, t: TranslatorFn): string {
  const hop = trace.hops[step];
  if (!hop) return '';
  return t('simulation.steps.readout', {
    current: step + 1,
    total: trace.hops.length,
    node: hop.nodeLabel,
    event: eventWord(hop.event, t),
  });
}

/** How a finished trace ended, in a sentence; empty while it has not ended. */
export function traceOutcome(trace: PacketTrace, t: TranslatorFn): string {
  const last = packetEnd(trace);
  if (!last) return '';
  if (trace.status === 'delivered') {
    // A ping's round trip: delivered at the destination, then its reply back
    // at the sender (REQ-596). "It ended at Client" read as if it never left.
    const reached = trace.hops.find((hop) => hop.event === 'deliver');
    if (reached && reached.nodeId !== last.nodeId && last.nodeId === trace.hops[0]?.nodeId) {
      return t('simulation.steps.deliveredRoundTrip', {
        target: reached.nodeLabel,
        node: last.nodeLabel,
      });
    }
    return t('simulation.steps.delivered', { node: last.nodeLabel });
  }
  if (trace.status === 'dropped') {
    return t('simulation.steps.dropped', {
      node: last.nodeLabel,
      reason: last.reason ?? eventWord('drop', t),
    });
  }
  return '';
}

const TTL_DROPS = new Set(['ttl-exceeded', 'ttl-expired']);

/**
 * The TTL a hop of the packet itself carries (REQ-592): "TTL n" where it does
 * not change, "TTL n→m" where the device sends it on with less, "TTL n→0 ✗"
 * where a router drops it because it ran out. Null for a neighbour lookup,
 * which is a frame of its own.
 */
export function ttlBadge(trace: Pick<PacketTrace, 'hops'>, index: number): string | null {
  const hop = trace.hops[index];
  if (!hop || isNeighborLookupHop(hop)) return null;
  if (hop.event === 'drop' && TTL_DROPS.has(hop.reason ?? '')) {
    return `TTL ${Math.max(hop.ttl, 1)}→0 ✗`;
  }
  // The next hop of the same packet: a new packet starts at a 'create'.
  for (const next of trace.hops.slice(index + 1)) {
    if (next.event === 'create') break;
    if (isNeighborLookupHop(next)) continue;
    return next.ttl < hop.ttl ? `TTL ${hop.ttl}→${next.ttl}` : `TTL ${hop.ttl}`;
  }
  return `TTL ${hop.ttl}`;
}
