import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useLazyDropWords } from './useLazyDropWords';
import { ownDropKey } from '../engine/bubbleText';
import { DROP_REASON_KEYS } from '../engine/packetStory';
import { floodNote } from './floodWords';
import { useNdpT } from './ndpWords';
import type { TranslatorFn } from '../../i18n/types';
import { useI18n } from '../../i18n/useI18n';
import { traceEventId } from '../../sandbox/annotations/anchors';
import { useSandboxOrNull } from '../../sandbox/useSandbox';
import { useSimulation } from '../../simulation/SimulationContext';
import type { PacketHop, PacketTrace } from '../../types/simulation';
import { TraceAnnotationAnchor } from '../sandbox/annotations/TraceAnnotationAnchor';
import { useNetlabContext } from '../NetlabContext';
import { usePlayback } from './playback';
import { usePacketReach } from './usePacketReach';
import { TraceSelector } from './TraceSelector';
import { TRACE_FILTER_PARAM, TraceFilterInput } from './traceFilter/TraceFilterInput';
import type { TraceFilterPredicate, TraceFilterResult } from './traceFilter/parser';
import { NARROW_CSS, eventWord, ttlBadge } from './traceWords';

const EVENT_COLORS: Record<string, string> = {
  create: 'var(--netlab-accent-cyan)',
  forward: 'var(--netlab-accent-green)',
  deliver: 'var(--netlab-accent-green)',
  drop: 'var(--netlab-accent-red)',
  'arp-request': 'var(--netlab-accent-orange)',
  'arp-reply': 'var(--netlab-accent-orange)',
  'ndp-solicit': 'var(--netlab-accent-orange)',
  'ndp-advert': 'var(--netlab-accent-orange)',
};

const EVENT_LABELS: Record<string, string> = {
  create: 'CREATE',
  forward: 'FWD',
  deliver: 'DELIVER',
  drop: 'DROP',
  'arp-request': 'ARP-REQ',
  'arp-reply': 'ARP-REP',
  'ndp-solicit': 'NS',
  'ndp-advert': 'NA',
};

// The codes stay as they are (the guide names them); each gets a plain gloss.
const EVENT_GLOSS_KEYS: Record<string, string> = {
  create: 'simulation.panelGloss.event.create',
  forward: 'simulation.panelGloss.event.forward',
  deliver: 'simulation.panelGloss.event.deliver',
  drop: 'simulation.panelGloss.event.drop',
  'arp-request': 'simulation.panelGloss.event.arpRequest',
  'arp-reply': 'simulation.panelGloss.event.arpReply',
  'ndp-solicit': 'simulation.panelGloss.event.ndpSolicit',
  'ndp-advert': 'simulation.panelGloss.event.ndpAdvert',
};

/**
 * A drop's reason in the words the canvas says it in (REQ-511): the
 * catalogue's own words for it, the words loaded on demand, or the packet
 * story's; a reason with none keeps its code.
 */
function formatDropReason(
  reason: string | undefined,
  t: TranslatorFn,
  has: ((key: string) => boolean) | undefined,
  lazySaid: string | null,
): string | null {
  if (!reason) return null;
  const own = ownDropKey(reason);
  if (has?.(own)) return t(own);
  if (lazySaid) return lazySaid;
  const key = DROP_REASON_KEYS[reason];
  return key ? t(key) : reason;
}

const LINK_REASON_KEYS: Record<string, string> = {
  loss: 'simulation.panelGloss.link.reason.loss',
  'queue-full': 'simulation.panelGloss.link.reason.queueFull',
  'class-queue-full': 'simulation.panelGloss.link.reason.classQueueFull',
  'link-failed': 'simulation.panelGloss.link.reason.linkFailed',
};

/** A shaped-link hop in words; null for a link action with nothing to say in words. */
function formatLinkHop(hop: PacketHop, t: TranslatorFn): string | null {
  const qos = hop.linkQos;
  if (hop.action === 'link:arrived' && qos?.totalLatencySteps !== undefined) {
    return t('simulation.panelGloss.link.arrived', { ms: qos.totalLatencySteps });
  }
  if (hop.action === 'link:dropped') {
    const reasonKey = qos?.reason !== undefined ? LINK_REASON_KEYS[qos.reason] : undefined;
    return reasonKey
      ? t('simulation.panelGloss.link.droppedReason', { reason: t(reasonKey) })
      : t('simulation.panelGloss.link.dropped');
  }
  if (hop.action === 'link:enqueued' && qos?.queueDepth !== undefined) {
    return t('simulation.panelGloss.link.enqueued', { depth: qos.queueDepth });
  }
  if (hop.action === 'link:dequeued' && qos?.queueDepth !== undefined) {
    return t('simulation.panelGloss.link.dequeued', { depth: qos.queueDepth });
  }
  return null;
}

function formatHopAnnotation(
  hop: PacketHop,
  t: TranslatorFn,
  locale: string,
  said: string | null = null,
): string | null {
  const parts: string[] = [];

  if (hop.action === 'fragment') {
    if (hop.fragmentIndex !== undefined && hop.fragmentCount !== undefined) {
      parts.push(`fragment ${hop.fragmentIndex + 1}/${hop.fragmentCount}`);
    } else {
      parts.push('fragment');
    }
  }

  if (hop.action === 'reassembly-pending') {
    parts.push('reassembly pending');
  }

  if (hop.action === 'reassembly-complete') {
    if (hop.fragmentCount !== undefined) {
      parts.push(`reassembled (${hop.fragmentCount} frags)`);
    } else {
      parts.push('reassembly complete');
    }
  }

  if (hop.nextHopMtu !== undefined) {
    parts.push(`mtu ${hop.nextHopMtu}`);
  }

  const linkText = hop.action?.startsWith('link:') ? formatLinkHop(hop, t) : null;
  if (linkText !== null) {
    parts.push(linkText);
  } else if (hop.action?.startsWith('link:')) {
    const label = hop.action.slice('link:'.length);
    const qos = hop.linkQos;
    if (qos?.totalLatencySteps !== undefined) {
      parts.push(`${label} ${qos.totalLatencySteps}ms`);
    } else if (qos?.reason !== undefined) {
      parts.push(`${label} ${qos.reason}`);
    } else if (qos?.queueDepth !== undefined) {
      parts.push(`${label} q=${qos.queueDepth}`);
    } else {
      parts.push(label);
    }
  }

  if (hop.action?.startsWith('shaper:')) {
    const label = hop.action.slice('shaper:'.length);
    const shaper = hop.shaperTrace;
    if (shaper?.reason) {
      parts.push(`${label} ${shaper.classId} ${shaper.reason}`);
    } else if (shaper) {
      parts.push(`${label} ${shaper.classId} q=${shaper.queueDepth}`);
    } else {
      parts.push(label);
    }
  }

  if (hop.action === 'ecmp:bucketed' && hop.ecmpTrace) {
    parts.push(
      `ecmp bucket ${hop.ecmpTrace.bucket + 1}/${hop.ecmpTrace.candidateCount} via ${
        hop.ecmpTrace.chosen.nextHop
      }`,
    );
  }

  if (hop.action?.startsWith('netflow:') && hop.observabilityTrace) {
    if (hop.observabilityTrace.kind === 'netflow:flow-update') {
      parts.push(
        `netflow update ${hop.observabilityTrace.packets} packets ${hop.observabilityTrace.bytes} bytes`,
      );
    } else if (hop.observabilityTrace.kind === 'netflow:flow-export') {
      parts.push(`netflow export ${hop.observabilityTrace.reason}`);
    }
  }

  if (hop.action?.startsWith('sflow:') && hop.observabilityTrace) {
    if (hop.observabilityTrace.kind === 'sflow:sampled') {
      parts.push(`sflow sample #${hop.observabilityTrace.sequence}`);
    } else if (hop.observabilityTrace.kind === 'sflow:dropped') {
      parts.push(`sflow dropped ${hop.observabilityTrace.reason}`);
    }
  }

  if (hop.action?.startsWith('tls:') && hop.tlsTrace) {
    if (hop.tlsTrace.kind === 'tls:client-hello') {
      parts.push(`tls client hello alpn=${hop.tlsTrace.alpnList.join(',')}`);
    } else if (hop.tlsTrace.kind === 'tls:server-hello') {
      parts.push(`tls server hello key_share=${hop.tlsTrace.keyShareLen}`);
    } else if (hop.tlsTrace.kind === 'tls:encrypted-extensions') {
      parts.push(`tls encrypted extensions alpn=${hop.tlsTrace.selectedAlpn ?? '-'}`);
    } else if (hop.tlsTrace.kind === 'tls:certificate') {
      parts.push(`tls certificate ${hop.tlsTrace.certBytes} bytes`);
    } else if (hop.tlsTrace.kind === 'tls:certificate-verify') {
      parts.push(`tls certificate verify ${hop.tlsTrace.sigBytes} bytes`);
    } else if (hop.tlsTrace.kind === 'tls:finished') {
      parts.push(`tls finished ${hop.tlsTrace.who}`);
    } else if (hop.tlsTrace.kind === 'tls:application-data') {
      parts.push(`tls application data ${hop.tlsTrace.bytes} bytes`);
    } else {
      parts.push(`tls alert ${hop.tlsTrace.description}`);
    }
  }

  if (hop.event === 'drop') {
    const reason = said;
    if (reason) {
      parts.push(reason);
    }
  }

  const flood = floodNote(hop, locale);
  if (flood) parts.push(flood);

  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The keys that go from row to row, as a listbox does (WAI-ARIA APG). */
const ROW_KEYS: Record<string, 'previous' | 'next' | 'first' | 'last' | undefined> = {
  ArrowUp: 'previous',
  ArrowDown: 'next',
  Home: 'first',
  End: 'last',
};

function HopRow({
  hop,
  trace,
  nextHopLabel,
  isActive,
  onClick,
  onEdit,
  onMove,
  isTabStop,
  ttl = null,
}: {
  hop: PacketHop;
  trace: PacketTrace;
  nextHopLabel: string | null;
  isActive: boolean;
  /** The TTL badge, when the timeline shows them (REQ-592). */
  ttl?: string | null;
  onClick: () => void;
  onEdit: (anchorElement: HTMLElement) => void;
  /** Go to another row of the list, from the keyboard. */
  onMove: (to: 'previous' | 'next' | 'first' | 'last') => void;
  /** The one row Tab stops at (REQ-710). */
  isTabStop: boolean;
}) {
  const { locale, has } = useI18n();
  const t = useNdpT();
  const color = EVENT_COLORS[hop.event] ?? 'var(--netlab-text-secondary)';
  const label = EVENT_LABELS[hop.event] ?? hop.event.toUpperCase();
  const glossKey = EVENT_GLOSS_KEYS[hop.event];
  const arp = useLazyDropWords(hop.event === 'drop');
  const dropReason =
    hop.event === 'drop'
      ? formatDropReason(hop.reason, t, has, arp?.dropWords(hop.reason, locale) ?? null)
      : null;
  const annotation = formatHopAnnotation(hop, t, locale, dropReason);

  return (
    <div
      role="option"
      data-testid="trace-hop"
      data-event={hop.event}
      {...(hop.flood ? { 'data-flooded': hop.flood.copies.length } : {})}
      aria-selected={isActive}
      tabIndex={isTabStop ? 0 : -1}
      onClick={onClick}
      onContextMenu={(event) => {
        event.preventDefault();
        onClick();
        onEdit(event.currentTarget);
      }}
      onKeyDown={(e) => {
        const move = e.target === e.currentTarget ? ROW_KEYS[e.key] : undefined;
        if (move && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          onMove(move);
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          e.preventDefault();
          onClick();
          onEdit(e.currentTarget);
        }
      }}
      title={dropReason ?? undefined}
      className="netlab-focus-ring"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        padding: '4px 8px',
        borderRadius: 4,
        cursor: 'pointer',
        background: isActive ? 'rgba(125, 211, 252, 0.08)' : 'transparent',
        borderLeft: isActive ? '2px solid var(--netlab-accent-cyan)' : '2px solid transparent',
        paddingLeft: isActive ? 6 : 8,
        marginBottom: 2,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span
          style={{
            color: 'var(--netlab-text-faint)',
            fontSize: 10,
            minWidth: 18,
            textAlign: 'right',
          }}
        >
          {hop.step}
        </span>
        <span
          aria-hidden="true"
          style={{
            width: 4,
            height: 4,
            borderRadius: '50%',
            background: EVENT_COLORS[hop.event] ?? 'var(--netlab-text-muted)',
            display: 'inline-block',
            flexShrink: 0,
            marginTop: 4,
          }}
        />
        <span
          title={glossKey ? t(glossKey) : undefined}
          style={{
            fontSize: 9,
            fontWeight: 'bold',
            padding: '1px 5px',
            borderRadius: 3,
            background: `${color}22`,
            color,
            minWidth: 46,
            textAlign: 'center',
          }}
        >
          {label}
        </span>
        <span style={{ color: 'var(--netlab-text-secondary)', fontSize: 10, flexShrink: 0 }}>
          {eventWord(hop.event, t)}
        </span>
        <TraceAnnotationAnchor traceEventId={traceEventId(trace, hop)} />
        <span
          style={{
            color: 'var(--netlab-text-primary)',
            fontSize: 11,
            flex: 1,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {hop.nodeLabel}
        </span>
        {hop.toNodeId && (
          <span style={{ color: 'var(--netlab-text-faint)', fontSize: 10 }}>
            → {nextHopLabel ?? hop.toNodeId}
          </span>
        )}
        {ttl && (
          <span
            data-testid="trace-hop-ttl"
            style={{
              flexShrink: 0,
              fontSize: 10,
              fontWeight: 'bold',
              padding: '1px 5px',
              borderRadius: 3,
              border: `1px solid ${ttl.endsWith('✗') ? 'var(--netlab-accent-red)' : 'var(--netlab-border-strong)'}`,
              color: ttl.endsWith('✗') ? 'var(--netlab-accent-red)' : 'var(--netlab-text-primary)',
              whiteSpace: 'nowrap',
            }}
          >
            {ttl}
          </span>
        )}
        {/* The 802.1Q tag the frame left with, so a trunk crossing stands out (REQ-491). */}
        {hop.vlanTag !== undefined && (
          <span
            data-testid="trace-hop-vlan-tag"
            title={t('simulation.timeline.vlanTagTitle', { vid: hop.vlanTag })}
            style={{
              flexShrink: 0,
              fontSize: 9,
              fontWeight: 'bold',
              padding: '1px 5px',
              borderRadius: 3,
              border: '1px solid var(--netlab-accent-cyan)',
              color: 'var(--netlab-accent-cyan)',
            }}
          >
            {t('simulation.timeline.vlanTag', { vid: hop.vlanTag })}
          </span>
        )}
      </div>
      {(hop.event === 'arp-request' || hop.event === 'arp-reply') && hop.arpFrame && (
        <span
          style={{
            color: 'var(--netlab-accent-orange)',
            fontSize: 9,
            // No opacity: the accent is already chosen to clear AA against the
            // theme's backgrounds, and fading it took this line to 4.49:1.
            paddingLeft: 28,
          }}
        >
          {hop.event === 'arp-request'
            ? t('simulation.timeline.arpWho', { ip: hop.dstIp })
            : t('simulation.timeline.arpIs', { ip: hop.srcIp, mac: hop.arpFrame.srcMac })}
        </span>
      )}
      {hop.ndpFrame && (
        <span style={{ color: 'var(--netlab-accent-orange)', fontSize: 9, paddingLeft: 28 }}>
          {hop.event === 'ndp-solicit'
            ? t('simulation.timeline.arpWho', { ip: hop.ndpFrame.payload.payload.targetAddress })
            : t('simulation.timeline.arpIs', {
                ip: hop.ndpFrame.payload.payload.targetAddress,
                mac: hop.ndpFrame.srcMac,
              })}
        </span>
      )}
      {annotation && (
        <span style={{ color: 'var(--netlab-text-secondary)', fontSize: 9, paddingLeft: 28 }}>
          {annotation}
        </span>
      )}
    </div>
  );
}

/**
 * The header badge counts the steps of the selected trace, not the traces in
 * the list, so it says so (TC-2260); a bare number beside many flows misled.
 */
function stepCountLabel(count: number, locale: string): string {
  if (locale === 'ja') return `この通信は ${count} ステップ`;
  return `${count} ${count === 1 ? 'step' : 'steps'} in this trace`;
}

const identityFilter: TraceFilterPredicate = () => true;

export interface PacketTimelineProps {
  readonly filter?: TraceFilterPredicate;
  /** Show each hop's TTL as a badge: `TTL 2`, `TTL 2→1`, `TTL 1→0 ✗` (REQ-592). */
  readonly showTtl?: boolean;
  /**
   * While the whole journey travels on the diagram, list only the hops the
   * packet has got to, and keep the step count back until it rests (REQ-747).
   */
  readonly holdUnreached?: boolean;
}

export const PacketTimeline = memo(function PacketTimeline({
  filter,
  showTtl = false,
  holdUnreached = false,
}: PacketTimelineProps = {}) {
  const t = useNdpT();
  const { locale } = useI18n();
  const { topology } = useNetlabContext();
  const { state, exportPcap } = useSimulation();
  const playback = usePlayback();
  const sandbox = useSandboxOrNull();
  const { currentTraceId, currentStep, selectedHop } = state;
  const { trace } = playback;
  const [inputFilter, setInputFilter] = useState<TraceFilterPredicate>(() => identityFilter);
  // The filter and the capture download are tools for someone who already
  // reads traces; they wait behind a disclosure unless a filter is in force.
  const [advancedOpen, setAdvancedOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has(TRACE_FILTER_PARAM),
  );
  const activeFilter = filter ?? inputFilter;
  const reach = usePacketReach(holdUnreached);
  const visibleHops = trace
    ? trace.hops.filter((hop) => (reach === null || hop.step <= reach) && activeFilter(hop))
    : [];
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeStep = selectedHop?.step ?? currentStep;
  // One Tab stop for the whole list: the hop being shown, else the first row.
  const tabStop =
    (visibleHops.find((hop) => hop.step === activeStep) ?? visibleHops[0])?.step ?? -1;
  const moveRow = (from: number, to: 'previous' | 'next' | 'first' | 'last') => {
    const last = visibleHops.length - 1;
    const target =
      visibleHops[
        to === 'first'
          ? 0
          : to === 'last'
            ? last
            : Math.max(0, Math.min(last, from + (to === 'next' ? 1 : -1)))
      ];
    if (!target) return;
    playback.jump(target.step);
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-step="${target.step}"] [role="option"]`)
      ?.focus({ preventScroll: true });
  };
  const handleParseFilter = useCallback((result: TraceFilterResult) => {
    if (result.ok) {
      setInputFilter(() => result.predicate);
    }
  }, []);

  // Auto-scroll to active row
  useEffect(() => {
    if (!scrollRef.current || activeStep < 0) return;
    const activeRow = scrollRef.current.querySelector<HTMLElement>(`[data-step="${activeStep}"]`);
    if (!activeRow) return;
    // Only the timeline's own boxes move. scrollIntoView also scrolled the
    // page, which slid the step button out from under the press that caused it.
    const row = activeRow.getBoundingClientRect();
    for (const box of [scrollRef.current, scrollRef.current.parentElement]) {
      if (!box || box.scrollHeight <= box.clientHeight) continue;
      const view = box.getBoundingClientRect();
      if (row.top < view.top) box.scrollTop -= view.top - row.top;
      else if (row.bottom > view.bottom) box.scrollTop += row.bottom - view.bottom;
    }
  }, [activeStep]);

  function handleDownloadPcap() {
    const bytes = exportPcap(currentTraceId ?? undefined);
    const blob = new Blob([Uint8Array.from(bytes)], { type: 'application/vnd.tcpdump.pcap' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `netlab-trace-${currentTraceId ?? 'export'}.pcap`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      data-testid="demo-trace-log"
      className="netlab-grow-box"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        fontFamily: 'monospace',
      }}
    >
      <style>{NARROW_CSS}</style>
      {/* Section header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          height: 28,
          padding: '0 8px',
          borderBottom: '1px solid var(--netlab-border-subtle)',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: 1,
            color: 'var(--netlab-text-secondary)',
            textTransform: 'uppercase',
          }}
        >
          {t('simulation.timeline.heading')}
        </span>
        {trace && reach === null && (
          <span
            style={{
              background: 'var(--netlab-bg-elevated)',
              color: 'var(--netlab-text-muted)',
              fontSize: 10,
              borderRadius: 10,
              padding: '1px 6px',
            }}
          >
            {stepCountLabel(trace.hops.length, locale)}
          </span>
        )}
        <button
          type="button"
          aria-label={t('simulation.timeline.clear')}
          onClick={playback.reset}
          style={{
            marginLeft: 'auto',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--netlab-text-muted)',
            fontFamily: 'monospace',
            fontSize: 11,
            padding: '0 4px',
          }}
          className="netlab-focus-ring"
        >
          ✕
        </button>
      </div>

      <div style={{ padding: '6px 10px 0', flexShrink: 0 }}>
        <TraceSelector />
        <button
          type="button"
          data-testid="trace-advanced-toggle"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((open) => !open)}
          className="netlab-focus-ring netlab-tap"
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            color: 'var(--netlab-text-muted)',
            fontFamily: 'monospace',
            fontSize: 10,
            textAlign: 'left',
          }}
        >
          {advancedOpen ? '▾' : '▸'} {t('simulation.timeline.advanced')}
        </button>
      </div>
      <div data-testid="trace-advanced" hidden={!advancedOpen} style={{ flexShrink: 0 }}>
        {filter === undefined && <TraceFilterInput onParse={handleParseFilter} />}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '2px 10px 0',
          }}
        >
          <div
            aria-live="polite"
            data-testid="trace-filter-status"
            style={{ fontSize: 10, color: 'var(--netlab-text-muted)', fontFamily: 'monospace' }}
          >
            {trace &&
              t('simulation.timeline.hopsShown', {
                shown: visibleHops.length,
                total: trace.hops.length,
              })}
          </div>
          <button
            type="button"
            onClick={handleDownloadPcap}
            disabled={!currentTraceId}
            style={{
              padding: '2px 8px',
              fontSize: 11,
              borderRadius: 4,
              border: '1px solid var(--netlab-border)',
              background: 'var(--netlab-bg-surface)',
              color: currentTraceId ? 'var(--netlab-text-primary)' : 'var(--netlab-text-muted)',
              cursor: currentTraceId ? 'pointer' : 'default',
              flexShrink: 0,
              fontFamily: 'monospace',
            }}
          >
            {t('simulation.timeline.downloadPcap')}
          </button>
        </div>
      </div>

      {trace && visibleHops.length > 0 ? (
        <div
          data-testid="trace-event-gloss"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '2px 10px',
            padding: '6px 14px 0',
            color: 'var(--netlab-text-secondary)',
            fontSize: 10,
            flexShrink: 0,
          }}
        >
          {Object.keys(EVENT_GLOSS_KEYS)
            .filter((event) => visibleHops.some((hop) => hop.event === event))
            .map((event) => (
              <span key={event}>{t(EVENT_GLOSS_KEYS[event] ?? '')}</span>
            ))}
        </div>
      ) : null}
      <div
        ref={scrollRef}
        role={trace ? 'listbox' : 'region'}
        aria-label={t('simulation.timeline.hops')}
        // The rows are the stops; an empty list has none, and may still scroll.
        tabIndex={visibleHops.length > 0 ? undefined : 0}
        className="netlab-grow"
        style={{ flex: 1, overflowY: 'auto', padding: '6px 4px' }}
      >
        {!trace ? (
          <div style={{ color: 'var(--netlab-text-muted)', fontSize: 11, padding: '8px 8px' }}>
            {t('simulation.timeline.empty')}
          </div>
        ) : (
          visibleHops.map((hop, index) => (
            <div key={hop.step} data-step={hop.step} role="presentation">
              <HopRow
                hop={hop}
                trace={trace}
                nextHopLabel={
                  hop.toNodeId
                    ? (topology.nodes.find((node) => node.id === hop.toNodeId)?.data.label ??
                      hop.toNodeId)
                    : null
                }
                isActive={hop.step === activeStep}
                ttl={showTtl ? ttlBadge(trace, trace.hops.indexOf(hop)) : null}
                isTabStop={hop.step === tabStop}
                onMove={(to) => moveRow(index, to)}
                onClick={() => playback.jump(hop.step)}
                onEdit={(anchorElement) => {
                  sandbox?.openEditPopover({
                    target: { kind: 'packet', traceId: trace.packetId, hopIndex: hop.step },
                    anchorElement,
                  });
                }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
});
