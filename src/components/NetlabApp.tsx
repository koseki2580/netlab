import type React from 'react';
import { NetlabError } from '../errors';
import { NetlabProvider } from './NetlabProvider';
import { NetlabCanvas } from './NetlabCanvas';
import { ThemeVarsSetContext } from './themeVarsContext';
import { SimulationProvider } from '../simulation/SimulationContext';
import { SimulationControls } from './simulation/SimulationControls';
import { PacketTimeline } from './simulation/PacketTimeline';
import { ResizableSidebar } from './ResizableSidebar';
import { RouteTable } from './controls/RouteTable';
import { AreaLegend } from './controls/AreaLegend';
import { SimulationOverlayDock } from './simulation/SimulationOverlayDock';
import type { NetworkTopologyInput } from '../types/topology';
import { NETLAB_DARK_THEME, themeToVars } from '../theme';
import type { NetlabTheme } from '../theme';
import { resolveColorMode, type NetlabColorMode } from '../utils/themeUtils';
import type { NetlabEmbedMode, ParentOrigin } from '../embed/protocol';
import type { SandboxControlMode } from '../controlled/sandbox-mode';

/** Props of {@link NetlabApp}. */
export interface NetlabAppProps {
  /** The network topology to display. `areas` and `routeTables` may be left out. */
  topology: NetworkTopologyInput;
  /** Container width — pixels or any CSS length string. Default: `'100%'` */
  width?: number | string;
  /** Container height — pixels or any CSS length string. Default: `500` */
  height?: number | string;
  /**
   * Enable simulation mode.
   * Mounts SimulationProvider and shows the toolbar, PacketViewer, and
   * (by default) the PacketTimeline sidebar.
   * Default: `false`
   */
  simulation?: boolean;
  /**
   * Show the resizable PacketTimeline sidebar.
   * Only meaningful when `simulation` is `true`.
   * Default: same as `simulation`
   */
  timeline?: boolean;
  /**
   * Show the RouteTable overlay.
   * Default: auto-detected — enabled when any node has `data.role === 'router'`.
   */
  routeTable?: boolean;
  /**
   * Show the AreaLegend overlay.
   * Default: auto-detected — enabled when `topology.areas.length > 0`.
   */
  areaLegend?: boolean;
  /**
   * Color theme. Missing fields fall back to `NETLAB_DARK_THEME`.
   * Theme tokens are injected as CSS custom properties (`--netlab-*`) on the
   * outermost container and can also be overridden via external CSS.
   * See docs/ui/theming.md for the full token reference.
   */
  theme?: Partial<NetlabTheme>;
  /** Additional styles merged into the outermost container div. */
  style?: React.CSSProperties;
  /** CSS class applied to the outermost container div. */
  className?: string;
  /** Enable the interactive sandbox surface. */
  sandboxEnabled?: boolean;
  /** Controlled-topology reconciliation mode used when sandbox is enabled. Default: `'sandbox-owns'`. */
  sandboxControlMode?: SandboxControlMode;
  /** Iframe-friendly sandbox chrome mode. */
  embedMode?: NetlabEmbedMode;
  /** Allowed parent origins for sandbox child events. */
  parentOrigin?: ParentOrigin;
  /**
   * Run the simulation on the main thread instead of in a worker (default `false`). Use it where
   * workers cannot start, e.g. under a Content-Security-Policy without `worker-src blob:`.
   * Only meaningful when `simulation` is `true`.
   */
  useMainThread?: boolean;
}

// ─── Private sub-components ────────────────────────────────────────────────

interface LayoutFlags {
  showTimeline: boolean;
  showRouteTable: boolean;
  showAreaLegend: boolean;
  colorMode: NetlabColorMode;
}

function StaticLayout({ showRouteTable, showAreaLegend, colorMode }: LayoutFlags) {
  return (
    <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
      <NetlabCanvas colorMode={colorMode}>{showAreaLegend && <AreaLegend />}</NetlabCanvas>
      {showRouteTable && <RouteTable />}
    </div>
  );
}

// SimulationLayout is only ever rendered inside a SimulationProvider,
// so useSimulation() calls inside SimulationControls, PacketViewer,
// and PacketTimeline are safe here.
function SimulationLayout({
  showTimeline,
  showRouteTable,
  showAreaLegend,
  colorMode,
}: LayoutFlags) {
  return (
    <>
      {/* Toolbar */}
      <div
        style={{
          flexShrink: 0,
          background: 'var(--netlab-bg-surface)',
          borderBottom: '1px solid var(--netlab-border)',
        }}
      >
        <SimulationControls />
      </div>

      {/* Canvas row */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          <NetlabCanvas colorMode={colorMode}>{showAreaLegend && <AreaLegend />}</NetlabCanvas>
          <SimulationOverlayDock showRouteTable={showRouteTable} />
        </div>

        {showTimeline && (
          <ResizableSidebar
            defaultWidth={260}
            style={{
              background: 'var(--netlab-bg-primary)',
              borderLeft: '1px solid var(--netlab-bg-surface)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <PacketTimeline />
          </ResizableSidebar>
        )}
      </div>
    </>
  );
}

// ─── Public component ───────────────────────────────────────────────────────

/**
 * A ready-made netlab view: provider, canvas, optional simulation toolbar and
 * timeline, route table and area legend in one component.
 */
export function NetlabApp({
  topology,
  width = '100%',
  height = 500,
  simulation = false,
  timeline,
  routeTable,
  areaLegend,
  theme,
  style,
  className,
  sandboxEnabled,
  sandboxControlMode,
  embedMode,
  parentOrigin,
  useMainThread = false,
}: NetlabAppProps) {
  // Types rule this out, but a topology that is still loading, or JSON of another shape, arrives
  // here at run time (REQ-702).
  const given = topology as Partial<NetworkTopologyInput> | null | undefined;
  if (!given?.nodes || !given.edges) {
    throw new NetlabError({
      code: 'config/missing-topology',
      message:
        'NetlabApp: `topology` must be an object with `nodes` and `edges` arrays. While it loads, render something else.',
    });
  }

  const hasRouters = topology.nodes.some((n) => n.data.role === 'router');
  const hasAreas = (topology.areas ?? []).length > 0;
  const resolvedTheme: NetlabTheme = { ...NETLAB_DARK_THEME, ...theme };
  const colorMode = resolveColorMode(resolvedTheme.bgPrimary);

  const flags: LayoutFlags = {
    showTimeline: timeline ?? simulation,
    showRouteTable: routeTable ?? hasRouters,
    showAreaLegend: areaLegend ?? hasAreas,
    colorMode,
  };

  const containerStyle: React.CSSProperties = {
    ...themeToVars(resolvedTheme),
    width,
    height,
    // The height is a floor, not an opening bid. Dropped into a flexible
    // column — which is most page layouts — an item with `overflow: hidden` can
    // be shrunk to nothing, and the embed demo showed two blank bands of page
    // where a network should have been.
    flexShrink: 0,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--netlab-bg-primary)',
    ...style,
  };

  return (
    <NetlabProvider
      topology={topology}
      {...(sandboxEnabled !== undefined ? { sandboxEnabled } : {})}
      {...(sandboxEnabled
        ? { sandboxControlMode: sandboxControlMode ?? ('sandbox-owns' as const) }
        : {})}
      {...(embedMode !== undefined ? { embedMode } : {})}
      {...(parentOrigin !== undefined ? { parentOrigin } : {})}
    >
      <div style={containerStyle} className={className}>
        <ThemeVarsSetContext.Provider value={true}>
          {simulation ? (
            <SimulationProvider useMainThread={useMainThread}>
              <SimulationLayout {...flags} />
            </SimulationProvider>
          ) : (
            <StaticLayout {...flags} />
          )}
        </ThemeVarsSetContext.Provider>
      </div>
    </NetlabProvider>
  );
}
