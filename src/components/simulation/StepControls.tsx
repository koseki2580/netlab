import { useEffect, useRef } from 'react';
import { useSimulation } from '../../simulation/SimulationContext';
import { routingVerdict } from '../../simulation/pipeline/dispatch/routingHelpers';
import type { PacketHop, RoutingDecision } from '../../types/simulation';
import { usePlayback } from './playback';
import { TraceSelector } from './TraceSelector';
import { NARROW_CSS, hopReadout, traceOutcome } from './traceWords';
import { useJourneyInFlight } from './usePacketInFlight';
import { useNdpT } from './ndpWords';
import { useI18n } from '../../i18n/useI18n';
import { bubbleText } from '../engine/bubbleText';
import { bubbleForHop } from '../engine/packetStory';
import { useLazyDropWords } from './useLazyDropWords';

// ── Style constants (dark theme, monospace) ───────────────────────────────────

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

// A gap and shrinkable columns keep a prefix and its next hop from running
// together ("203.0.113.0/24192.168.1.2") when the rail is narrow.
const ROUTE_GRID_COLUMNS = 'minmax(0, 1.3fr) minmax(0, 1.2fr) minmax(0, 0.9fr) 32px 44px 64px';
const ROUTE_GRID_GAP = 8;

// ── Sub-components ────────────────────────────────────────────────────────────

interface HopHeaderProps {
  hop: PacketHop;
  current: number;
  total: number;
}

function HopHeader({ hop, current, total }: HopHeaderProps) {
  const t = useNdpT();
  const eventColor = EVENT_COLORS[hop.event] ?? 'var(--netlab-text-secondary)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 11, color: 'var(--netlab-text-secondary)' }}>
        {t('simulation.steps.hopOf', { current, total })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: 4,
            fontSize: 11,
            fontWeight: 'bold',
            letterSpacing: 0.5,
            background: `${eventColor}22`,
            color: eventColor,
            border: `1px solid ${eventColor}44`,
          }}
        >
          {hop.event.toUpperCase()}
        </span>
        <span style={{ fontSize: 13, fontWeight: 'bold', color: 'var(--netlab-text-primary)' }}>
          {hop.nodeLabel}
        </span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--netlab-text-secondary)' }}>
        {/* ARP has no TTL (RFC 826); NDP has hop limit 255 (REQ-354). */}
        {`${hop.srcIp} → ${hop.dstIp} \u00a0|\u00a0 ${hop.arpFrame ? '' : `${hop.ndpFrame ? 'Hop Limit' : 'TTL'} ${hop.ttl} \u00a0|\u00a0 `}${hop.protocol}`}
      </div>
    </div>
  );
}

interface RoutingTableProps {
  decision: RoutingDecision;
}

function RoutingTable({ decision }: RoutingTableProps) {
  const { candidates, winner } = decision;
  const t = useNdpT();
  const verdict = routingVerdict(decision);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-secondary)',
        }}
      >
        {t('simulation.steps.lpmHeading')}
      </div>

      <div
        role="table"
        aria-label={t('simulation.steps.lpmHeading')}
        style={{
          border: '1px solid var(--netlab-bg-surface)',
          borderRadius: 6,
          overflow: 'hidden',
          fontSize: 11,
          fontFamily: 'monospace',
        }}
      >
        {/* Header row */}
        <div
          role="row"
          style={{
            display: 'grid',
            gridTemplateColumns: ROUTE_GRID_COLUMNS,
            columnGap: ROUTE_GRID_GAP,
            padding: '4px 8px',
            background: 'var(--netlab-bg-surface)',
            color: 'var(--netlab-text-secondary)',
            fontWeight: 'bold',
            letterSpacing: 0.5,
            fontSize: 10,
          }}
        >
          <span role="columnheader">{t('simulation.steps.column.destination')}</span>
          <span role="columnheader">{t('simulation.steps.column.nextHop')}</span>
          <span role="columnheader">{t('simulation.steps.column.protocol')}</span>
          <span
            role="columnheader"
            data-testid="step-route-ad-header"
            title={t('simulation.panelGloss.ad.title')}
            style={{ cursor: 'help', textDecoration: 'underline dotted' }}
          >
            AD
          </span>
          <span role="columnheader">{t('simulation.steps.column.metric')}</span>
          <span role="columnheader" aria-label={t('simulation.steps.column.result')}></span>
        </div>

        {/* Data rows */}
        {candidates.map((c, i) => {
          let rowBg = 'var(--netlab-bg-primary)';
          let badgeColor = 'transparent';
          let badgeTextColor = 'transparent';
          let badgeText = '';

          if (c.selectedByLpm) {
            rowBg = 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)';
            badgeColor = 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)';
            badgeTextColor = 'var(--netlab-accent-green)';
            badgeText = t('simulation.steps.match');
          } else if (c.matched) {
            rowBg = 'color-mix(in srgb, var(--netlab-accent-orange) 18%, transparent)';
            badgeColor = 'color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)';
            badgeTextColor = 'var(--netlab-accent-yellow)';
            badgeText = t('simulation.steps.matched');
          }

          return (
            <div
              key={i}
              role="row"
              style={{
                display: 'grid',
                gridTemplateColumns: ROUTE_GRID_COLUMNS,
                columnGap: ROUTE_GRID_GAP,
                padding: '5px 8px',
                background: rowBg,
                borderTop: '1px solid var(--netlab-bg-surface)',
                color: c.matched ? 'var(--netlab-text-primary)' : 'var(--netlab-text-secondary)',
                alignItems: 'center',
              }}
            >
              <span
                role="cell"
                data-testid="step-route-destination"
                style={{ overflowWrap: 'anywhere' }}
              >
                {c.destination}
              </span>
              <span
                role="cell"
                data-testid="step-route-next-hop"
                style={{ overflowWrap: 'anywhere' }}
              >
                {c.nextHop}
              </span>
              <span role="cell" style={{ overflowWrap: 'anywhere' }}>
                {c.protocol}
              </span>
              <span role="cell">{c.adminDistance}</span>
              <span role="cell">{c.metric}</span>
              <span role="cell">
                {badgeText && (
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '1px 5px',
                      borderRadius: 3,
                      fontSize: 10,
                      background: badgeColor,
                      color: badgeTextColor,
                      fontWeight: 'bold',
                    }}
                  >
                    {badgeText}
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div
        data-testid="step-route-ad-caption"
        style={{ fontSize: 10, color: 'var(--netlab-text-secondary)' }}
      >
        {t('simulation.panelGloss.adCaption')}
      </div>

      {/* Explanation */}
      <div
        data-testid="step-route-verdict"
        style={{
          fontSize: 11,
          color: winner ? 'var(--netlab-accent-green)' : 'var(--netlab-accent-yellow)',
          padding: '6px 8px',
          background: winner
            ? 'color-mix(in srgb, var(--netlab-accent-green) 8%, transparent)'
            : 'color-mix(in srgb, var(--netlab-accent-yellow) 8%, transparent)',
          borderRadius: 4,
          border: `1px solid ${winner ? 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)' : 'color-mix(in srgb, var(--netlab-accent-yellow) 18%, transparent)'}`,
        }}
      >
        {t(verdict.key, verdict.params)}
      </div>
    </div>
  );
}

// ── StepEntry: one hop in the accumulated log ─────────────────────────────────

interface StepEntryProps {
  hop: PacketHop;
  isCurrent: boolean;
  isLast: boolean;
  totalHops: number;
}

function StepEntry({ hop, isCurrent, isLast, totalHops }: StepEntryProps) {
  const t = useNdpT();
  const words = useI18n();
  const dropped = hop.event === 'drop' && !hop.routingDecision && Boolean(hop.reason);
  const lazy = useLazyDropWords(dropped);
  // The drop said as the canvas and its status region say it (REQ-751).
  const dropSaid = dropped
    ? bubbleText(bubbleForHop(hop), { locale: words.locale, t: words.t, has: words.has, lazy })
    : null;
  const circleColor = isCurrent ? 'var(--netlab-accent-cyan)' : 'var(--netlab-border)';
  const circleBorder = isCurrent ? 'var(--netlab-accent-cyan)' : 'var(--netlab-text-muted)';

  return (
    <div style={{ display: 'flex', gap: 0 }}>
      {/* Timeline column: circle + connector */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: 24,
          flexShrink: 0,
          paddingTop: 2,
        }}
      >
        {/* Circle indicator */}
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: isCurrent ? circleColor : 'transparent',
            border: `2px solid ${circleBorder}`,
            flexShrink: 0,
          }}
        />
        {/* Connector line — omitted after last entry */}
        {!isLast && (
          <div
            style={{
              width: 2,
              flex: 1,
              minHeight: 12,
              background: 'var(--netlab-bg-surface)',
              marginTop: 2,
            }}
          />
        )}
      </div>

      {/* Content column */}
      <div
        style={{
          flex: 1,
          paddingLeft: 8,
          paddingBottom: isLast ? 0 : 16,
          borderLeft: isCurrent ? '2px solid #7dd3fc22' : '2px solid transparent',
          marginLeft: -2,
        }}
      >
        <HopHeader hop={hop} current={hop.step + 1} total={totalHops} />

        {hop.routingDecision && (
          <div style={{ marginTop: 10 }}>
            <RoutingTable decision={hop.routingDecision} />
          </div>
        )}

        {dropped && (
          <div
            style={{
              marginTop: 8,
              padding: '8px 12px',
              background: 'color-mix(in srgb, var(--netlab-accent-red) 18%, transparent)',
              border: '1px solid color-mix(in srgb, var(--netlab-accent-red) 30%, transparent)',
              borderRadius: 6,
              fontSize: 12,
              color: 'var(--netlab-accent-red)',
            }}
          >
            {dropSaid ?? t('simulation.steps.dropReason', { reason: hop.reason ?? '' })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export interface StepControlsProps {
  /**
   * Whether stepping is this demo's primary action.
   *
   * Most demos are driven entirely by stepping, so it defaults to true. A demo
   * that has its own "start the exchange" button passes false: two elements
   * claiming `demo-primary-action` on one page makes the id ambiguous, and the
   * test then clicks whichever happens to come first.
   */
  primary?: boolean;
  /**
   * Whether "next step" carries on into the next recorded trace once the
   * current one has played through. A lesson that records one exchange as
   * several traces (DHCP's four messages, TCP's three segments) turns it on,
   * so stepping walks the whole exchange instead of stopping after one message.
   */
  continueAcrossTraces?: boolean;
}

export function StepControls({
  primary = true,
  continueAcrossTraces = false,
}: StepControlsProps = {}) {
  const t = useNdpT();
  const { state } = useSimulation();
  const playback = usePlayback({ continueAcrossTraces });
  // How the send ended waits until it has been seen arriving (REQ-591).
  const sending = useJourneyInFlight();
  const { status, currentStep, traces } = state;
  const { trace, traceIndex, totalHops, nextTrace, continuesToNext } = playback;
  const revealedHops = trace ? trace.hops.slice(0, currentStep + 1) : [];
  const showExchangePosition = continueAcrossTraces && trace !== undefined && traces.length > 1;

  const stepDisabled =
    status === 'running' || status === 'idle' || (status === 'done' && !continuesToNext);
  const resetDisabled = status === 'idle';
  const idle = trace === undefined;

  // Auto-scroll log to bottom when a new step is revealed
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!logRef.current || currentStep < 0) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [currentStep]);

  return (
    <div
      data-testid="step-controls"
      style={{
        fontFamily: 'monospace',
        color: 'var(--netlab-text-primary)',
        background: 'var(--netlab-bg-primary)',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
      }}
    >
      {/* Sticky header */}
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--netlab-bg-surface)',
          flexShrink: 0,
          fontSize: 10,
          fontWeight: 'bold',
          letterSpacing: 1,
          color: 'var(--netlab-text-secondary)',
        }}
      >
        {t('simulation.steps.heading')}
      </div>

      <style>{NARROW_CSS}</style>
      {/* Controls first: the history grows below them, so the step button
          stays where it was pressed, and it holds to the top of whatever
          scrolls it once the history is longer than the panel. */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--netlab-bg-surface)',
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          position: 'sticky',
          top: 0,
          zIndex: 1,
          background: 'var(--netlab-bg-primary)',
        }}
      >
        {idle && (
          <div
            data-testid="step-idle-hint"
            style={{ color: 'var(--netlab-text-primary)', fontSize: 12, lineHeight: 1.6 }}
          >
            {t('simulation.steps.logIdle')}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={playback.step}
            data-testid={primary ? 'demo-primary-action' : 'demo-step-action'}
            disabled={stepDisabled}
            className="netlab-tap"
            style={{
              flex: 1,
              padding: idle ? '7px 11px' : '8px 12px',
              // With nothing to step through, this is not the button to press:
              // it stands back so the lesson's own start button leads.
              border: idle ? '1px dashed var(--netlab-border)' : 'none',
              borderRadius: 6,
              cursor: stepDisabled ? 'not-allowed' : 'pointer',
              fontSize: 13,
              fontWeight: idle ? 'normal' : 'bold',
              fontFamily: 'monospace',
              background: idle
                ? 'transparent'
                : stepDisabled
                  ? 'var(--netlab-bg-surface)'
                  : 'var(--netlab-accent-blue)',
              color: stepDisabled ? 'var(--netlab-text-muted)' : '#fff',
            }}
          >
            {t('simulation.steps.next')}
          </button>
          <button
            onClick={playback.reset}
            disabled={resetDisabled}
            className="netlab-tap"
            style={{
              padding: idle ? '7px 11px' : '8px 12px',
              border: idle ? '1px dashed var(--netlab-border)' : 'none',
              borderRadius: 6,
              cursor: resetDisabled ? 'not-allowed' : 'pointer',
              fontSize: 13,
              fontWeight: idle ? 'normal' : 'bold',
              fontFamily: 'monospace',
              background: idle
                ? 'transparent'
                : resetDisabled
                  ? 'var(--netlab-bg-surface)'
                  : 'var(--netlab-border)',
              color: resetDisabled ? 'var(--netlab-text-muted)' : 'var(--netlab-text-primary)',
            }}
          >
            {t('simulation.steps.reset')}
          </button>
        </div>
        {trace && (
          <>
            <div
              data-testid="step-readout"
              aria-live="polite"
              style={{ fontSize: 12, fontWeight: 'bold', color: 'var(--netlab-text-primary)' }}
            >
              {currentStep >= 0
                ? hopReadout(trace, currentStep, t)
                : sending
                  ? t('simulation.steps.sending')
                  : traceOutcome(trace, t)}
            </div>
            <div
              data-testid="step-hint"
              style={{ fontSize: 11, color: 'var(--netlab-text-secondary)', lineHeight: 1.5 }}
            >
              {status !== 'done'
                ? showExchangePosition
                  ? // Counted the way the position line counts: steps of this
                    // message, and messages in all (REQ-619d).
                    t('simulation.steps.logLoadedExchange', {
                      total: totalHops,
                      count: traces.length,
                    })
                  : t('simulation.steps.logLoaded', { total: totalHops })
                : continuesToNext && nextTrace
                  ? t('simulation.steps.statusNextTrace', {
                      total: totalHops,
                      label: nextTrace.label ?? '',
                    })
                  : t('simulation.steps.statusDone')}
            </div>
          </>
        )}
      </div>

      {/* Scrollable accumulated log */}
      <div
        ref={logRef}
        tabIndex={0}
        role="region"
        aria-label={t('simulation.steps.history')}
        data-testid="step-history"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px 16px',
        }}
      >
        <div style={{ marginBottom: 12 }}>
          <TraceSelector />
        </div>
        {showExchangePosition && trace && (
          <div
            data-testid="step-exchange-position"
            style={{
              marginBottom: 10,
              fontSize: 11,
              fontWeight: 'bold',
              color: 'var(--netlab-accent-cyan)',
            }}
          >
            {t('simulation.steps.exchangePosition', {
              current: traceIndex + 1,
              total: traces.length,
              label: trace.label ?? '',
            })}
          </div>
        )}
        {revealedHops.map((hop, idx) => (
          <StepEntry
            key={hop.step}
            hop={hop}
            isCurrent={hop.step === currentStep}
            isLast={idx === revealedHops.length - 1}
            totalHops={totalHops}
          />
        ))}
      </div>
    </div>
  );
}
