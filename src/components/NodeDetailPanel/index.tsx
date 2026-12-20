import { CANVAS_LAYER } from '../canvasLayers';
import { memo, useContext, useEffect, useRef } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { SimulationContext } from '../../simulation/SimulationContext';
import type { TopologySnapshot } from '../../types/topology';
import { useNetlabContext } from '../NetlabContext';
import { NetlabThemeScopeContext } from '../NetlabThemeScope';
import { useNetlabUI } from '../NetlabUIContext';
import { useViewport } from '../../utils/useViewport';
import {
  getPanelStyle,
  getTabOrientation,
  LearnerExplainerCallout,
  PanelHeader,
  ResizeHandle,
  TabNav,
} from './PanelChrome';
import { resolveLearnerExplainer, resolvePanelTarget } from './targetResolution';
import { vlanColor } from './_colors';
import { NodeTabs } from './tabs/NodeTabs';
import { defaultTab, visibleTabs } from './tabs/registry';
import { resolveDpTab, useNodeDetailDock, type DpMode } from './useNodeDetailDock';

export { vlanColor };

export interface NodeDetailPanelProps {
  editable?: boolean;
  onTopologyChange?: (topology: TopologySnapshot) => void;
  /**
   * Keep a device's learned state back until the travelling packet has made
   * its last visit to it (REQ-781). Default `false`.
   */
  holdUnreached?: boolean;
}

export const NodeDetailPanel = memo(function NodeDetailPanel({
  editable = false,
  onTopologyChange,
  holdUnreached = false,
}: NodeDetailPanelProps = {}) {
  const { t } = useI18n();
  const { selectedNodeId, setSelectedNodeId, selectedEdgeId, setSelectedEdgeId } = useNetlabUI();
  const { topology } = useNetlabContext();
  const simCtx = useContext(SimulationContext);
  const themeScope = useContext(NetlabThemeScopeContext);
  const dock = useNodeDetailDock();
  const { isNarrow } = useViewport();
  const activeSelectionId = selectedEdgeId ?? selectedNodeId;
  const canEdit = editable && onTopologyChange !== undefined;

  useEffect(() => {
    if (!activeSelectionId) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedNodeId(null);
        setSelectedEdgeId?.(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeSelectionId, setSelectedEdgeId, setSelectedNodeId]);

  // Opened from the keyboard, the panel takes the focus; closed, it gives it back
  // to the device rather than dropping it at the top of the page (REQ-711).
  // The canvas may redraw the device as it is selected, so the device is found
  // again by its id rather than kept.
  const panelRef = useRef<HTMLDivElement>(null);
  const keyboardRef = useRef(false);
  const openerRef = useRef<{ id: string; scope: ParentNode } | null>(null);
  useEffect(() => {
    const keyboard = () => {
      keyboardRef.current = true;
    };
    const pointer = () => {
      keyboardRef.current = false;
    };
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('pointerdown', pointer, true);
    return () => {
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('pointerdown', pointer, true);
    };
  }, []);
  useEffect(() => {
    const focused = document.activeElement;
    const lost = !focused || focused === document.body;
    if (activeSelectionId) {
      const onDevice = focused instanceof HTMLElement && focused.dataset.id === activeSelectionId;
      if (!keyboardRef.current || !(onDevice || lost)) return;
      openerRef.current = {
        id: activeSelectionId,
        scope: panelRef.current?.closest("[data-testid='netlab-canvas']") ?? document,
      };
      panelRef.current?.focus();
      return;
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (!opener || !lost) return;
    Array.from(opener.scope.querySelectorAll<HTMLElement>('[data-id][tabindex]'))
      .find((device) => device.dataset.id === opener.id)
      ?.focus();
  }, [activeSelectionId]);

  if (!selectedNodeId && !selectedEdgeId) return null;

  const panelTarget = resolvePanelTarget(topology, selectedNodeId, selectedEdgeId, t);
  if (!panelTarget) return null;

  const tabContext = { target: panelTarget.target, sandbox: canEdit };
  const tabs = visibleTabs(tabContext);
  const activeTab = resolveDpTab(
    dock.persistedTab,
    tabs.map((tab) => tab.id),
    defaultTab(tabContext),
  );
  const activeEntry = tabs.find((tab) => tab.id === activeTab);
  const { learnerKind, learnerCopy } = resolveLearnerExplainer(
    panelTarget.target.kind === 'node' ? panelTarget.node : undefined,
    themeScope?.audience ?? 'learner',
    t,
  );

  const closePanel = () => {
    setSelectedNodeId(null);
    setSelectedEdgeId?.(null);
  };
  const updateSnapshot = (update: (snapshot: TopologySnapshot) => TopologySnapshot) => {
    if (!onTopologyChange) return;
    onTopologyChange(
      update({ nodes: topology.nodes, edges: topology.edges, areas: topology.areas }),
    );
  };
  const orientation = getTabOrientation(dock.width);

  return (
    <>
      {isNarrow && (
        <div
          data-netlab-dp-backdrop
          aria-hidden="true"
          onClick={closePanel}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: CANVAS_LAYER.panelScrim,
            background: 'color-mix(in srgb, var(--netlab-bg-primary) 55%, transparent)',
          }}
        />
      )}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="false"
        aria-label={panelTarget.ariaLabel}
        tabIndex={0}
        className="netlab-dp-slide-in"
        data-netlab-dp
        data-dp-mode={isNarrow ? 'drawer' : dock.mode}
        data-dp-width={dock.width}
        style={getPanelStyle(dock.mode, dock.width, isNarrow)}
      >
        <ResizeHandle currentWidth={dock.width} onResize={dock.setWidth} />

        <PanelHeader
          targetKind={panelTarget.target.kind}
          title={panelTarget.title}
          headerEyebrow={panelTarget.headerEyebrow}
          mode={dock.mode}
          onToggleMode={() => dock.setMode(dock.mode === 'overlay' ? 'pinned' : 'overlay')}
          onClose={closePanel}
        />

        {learnerCopy && (
          <LearnerExplainerCallout learnerKind={learnerKind} learnerCopy={learnerCopy} />
        )}

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: orientation === 'column' ? 'row' : 'column',
          }}
        >
          <TabNav
            tabs={tabs}
            activeTab={activeTab}
            orientation={orientation}
            onSelect={dock.setTab}
          />
          <div
            data-netlab-dp-content
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: 'auto',
              padding: '10px 14px',
            }}
          >
            {activeEntry?.target === 'edge' && panelTarget.edge ? (
              <activeEntry.Component
                edge={panelTarget.edge}
                topology={topology}
                onTopologyChange={onTopologyChange}
                updateSnapshot={updateSnapshot}
              />
            ) : activeEntry?.target === 'node' && panelTarget.node && selectedNodeId ? (
              <NodeTabs
                Tab={activeEntry.Component}
                node={panelTarget.node}
                nodeId={selectedNodeId}
                canEdit={canEdit}
                topology={topology}
                updateSnapshot={updateSnapshot}
                simCtx={simCtx}
                holdUnreached={holdUnreached}
              />
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
});

export type { DpMode };
