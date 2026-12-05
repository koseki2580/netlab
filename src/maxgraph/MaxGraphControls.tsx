import { useI18n } from '../i18n/useI18n';

export interface MaxGraphControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomActual: () => void;
  onFit: () => void;
  /**
   * Snapping only means anything where devices can be dragged, so a canvas
   * that does not move its devices omits these and the control with them —
   * a button that does nothing is worse than no button.
   */
  gridEnabled?: boolean;
  onToggleGrid?: () => void;
  /**
   * Which corner the controls sit in, and how far up. The canvases put
   * different things in different corners — an areas legend bottom-left on the
   * simulator, nothing there on the editor — and controls hidden behind a panel
   * are controls the learner does not have. `in-flow` leaves the placing to a
   * parent that stacks other overlays with the controls.
   */
  placement?: 'bottom-left' | 'bottom-right' | 'in-flow';
  bottomOffset?: number;
}

// Theme tokens rather than fixed slate: a canvas dropped into a light-mode
// page draws these controls too, and a dark cluster in the corner of an
// otherwise light diagram reads as a rendering fault.
const BTN: React.CSSProperties = {
  font: 'inherit',
  fontSize: 12,
  lineHeight: 1,
  padding: '5px 8px',
  minWidth: 28,
  background: 'var(--netlab-bg-surface)',
  border: '1px solid var(--netlab-border)',
  borderRadius: 4,
  color: 'var(--netlab-text-primary)',
  cursor: 'pointer',
};

/**
 * Viewport controls for the maxGraph canvas — the counterpart to React Flow's
 * `<Controls>` and `<Background>`.
 *
 * Every control is a real button with a name, not an icon-only affordance: this
 * canvas is a learning surface and the actions have to be reachable by keyboard
 * and announced by a screen reader.
 */
export function MaxGraphControls({
  onZoomIn,
  onZoomOut,
  onZoomActual,
  onFit,
  gridEnabled,
  onToggleGrid,
  placement = 'bottom-left',
  bottomOffset = 8,
}: MaxGraphControlsProps) {
  const { t } = useI18n();
  return (
    <div
      data-testid="maxgraph-controls"
      data-canvas-overlay=""
      style={{
        ...(placement === 'in-flow'
          ? { pointerEvents: 'auto' }
          : {
              position: 'absolute',
              ...(placement === 'bottom-right' ? { right: 8 } : { left: 8 }),
              bottom: bottomOffset,
              zIndex: 2,
            }),
        display: 'flex',
        gap: 4,
        fontFamily: 'monospace',
      }}
    >
      <button
        type="button"
        style={BTN}
        onClick={onZoomIn}
        aria-label={t('simulation.canvas.zoomIn')}
        data-testid="maxgraph-zoom-in"
      >
        +
      </button>
      <button
        type="button"
        style={BTN}
        onClick={onZoomOut}
        aria-label={t('simulation.canvas.zoomOut')}
        data-testid="maxgraph-zoom-out"
      >
        −
      </button>
      <button
        type="button"
        style={BTN}
        onClick={onZoomActual}
        aria-label={t('simulation.canvas.zoomReset')}
        data-testid="maxgraph-zoom-reset"
      >
        1:1
      </button>
      <button
        type="button"
        style={BTN}
        onClick={onFit}
        aria-label={t('simulation.canvas.fitLabel')}
        data-testid="maxgraph-fit"
      >
        {t('simulation.canvas.fit')}
      </button>
      {onToggleGrid ? (
        <button
          type="button"
          style={{
            ...BTN,
            background: gridEnabled ? 'var(--netlab-bg-elevated)' : 'var(--netlab-bg-surface)',
          }}
          onClick={onToggleGrid}
          aria-pressed={gridEnabled ?? false}
          aria-label={t('simulation.canvas.gridLabel')}
          data-testid="maxgraph-grid"
        >
          {t('simulation.canvas.grid')}
        </button>
      ) : null}
    </div>
  );
}
