import { useContext } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useNetlabContext } from '../NetlabContext';
import { NetlabUIContext } from '../NetlabUIContext';

const LEGEND_STYLE: React.CSSProperties = {
  // The legend is a child of the canvas, so it is placed against the canvas.
  // `fixed` anchored it to the viewport instead, which put it on top of the
  // navigation rail and buried the Help button beneath it.
  position: 'absolute',
  left: 12,
  bottom: 20,
  background: 'var(--netlab-bg-panel)',
  border: '1px solid var(--netlab-border-subtle)',
  borderRadius: 8,
  width: 240,
  color: 'var(--netlab-text-primary)',
  fontSize: 11,
  fontFamily: 'monospace',
  zIndex: 100,
  overflow: 'hidden',
};

const AREA_COLORS: Record<string, string> = {
  private: '#3b82f6',
  public: 'var(--netlab-accent-green)',
  dmz: '#fb923c',
  management: '#a855f7',
};

/**
 * Legend of the enclosing `NetlabProvider`'s areas with their subnets; clicking
 * an area highlights it on the canvas. Render it as a child of `NetlabCanvas`.
 * Renders nothing when there are no areas.
 */
export function AreaLegend() {
  const { t } = useI18n();
  const { areas } = useNetlabContext();
  const ui = useContext(NetlabUIContext);

  if (areas.length === 0) return null;

  return (
    <div data-testid="area-legend" data-canvas-overlay="" style={LEGEND_STYLE}>
      <div
        style={{
          padding: '8px 12px 6px',
          borderBottom: '1px solid var(--netlab-border-subtle)',
          fontWeight: 700,
          color: 'var(--netlab-text-secondary)',
          fontSize: 10,
          letterSpacing: 1,
          textTransform: 'uppercase',
        }}
      >
        {t('simulation.areas.heading')}
      </div>
      <ul role="list" style={{ listStyle: 'none', margin: 0, padding: '4px 0' }}>
        {areas.map((area) => {
          const isHighlighted = ui?.highlightedAreaId === area.id;

          return (
            <li
              key={area.id}
              role="listitem"
              aria-current={isHighlighted ? 'true' : undefined}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                cursor: 'pointer',
                transition: 'background 0.1s',
                background: isHighlighted ? 'var(--netlab-bg-elevated)' : undefined,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLLIElement).style.background = 'var(--netlab-bg-elevated)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLLIElement).style.background = isHighlighted
                  ? 'var(--netlab-bg-elevated)'
                  : '';
              }}
              onClick={() => {
                ui?.setHighlightedAreaId(isHighlighted ? null : area.id);
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 2,
                  background: AREA_COLORS[area.type] ?? 'var(--netlab-text-secondary)',
                  opacity: 0.7,
                  flexShrink: 0,
                }}
              />
              <span style={{ color: 'var(--netlab-text-primary)', flex: 1 }}>{area.name}</span>
              <span
                style={{
                  color: 'var(--netlab-text-muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: 100,
                }}
              >
                {area.subnet}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
