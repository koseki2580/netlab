import { Suspense, lazy, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { NetlabError } from '../errors';
import { HookEngine } from '../hooks/HookEngine';
import { I18nProvider } from '../i18n/I18nProvider';
import { useI18n } from '../i18n/useI18n';
import { computeStp } from '../layers/l2-datalink/stp/computeStp';
import { warnMissingLayers } from '../registry/missingLayers';
import { protocolRegistry } from '../registry/ProtocolRegistry';
import { isDevelopment } from '../utils/isDevelopment';
import { logger } from '../utils/logger';
import { warnTopologyMistakes } from '../utils/topologyMistakes';
import type { NetlabEmbedMode, ParentOrigin } from '../embed/protocol';
import type { NetworkTopology, NetworkTopologyInput, TopologySnapshot } from '../types/topology';
import {
  DEFAULT_SANDBOX_PROPOSAL_TIMEOUT_MS,
  resolveSandboxControlMode,
  type ControlledTopologyChangeHandler,
  type SandboxControlMode,
  type SandboxEditProposalHandler,
} from '../controlled/sandbox-mode';
import { CryptoContext } from '../crypto/CryptoContext';
import { resolveProviderSync, type CryptoProviderSelection } from '../crypto/select';
import { NetlabContext } from './NetlabContext';

// Only a sandbox reads edits aloud, so its live region loads with the sandbox,
// not with every provider (REQ-550).
const SandboxNarrationRegion = lazy(() =>
  import('../sandbox/narration/SandboxNarrationRegion').then((module) => ({
    default: module.SandboxNarrationRegion,
  })),
);

interface ControlledNetlabProviderProps {
  /**
   * Controlled topology: rendered as given on every change. Route tables and
   * spanning-tree state are recomputed from it, so `routeTables` may be
   * empty or left out, as may `areas` (REQ-580).
   */
  topology: NetworkTopologyInput;
  /** Ignored when `topology` is given. */
  defaultTopology?: TopologySnapshot;
  /** Content rendered inside the provider; `NetlabCanvas` and the other netlab components must be descendants. */
  children: ReactNode;
  /** Id of a registered tutorial to run over the simulation. Takes effect inside a `SimulationProvider`. */
  tutorialId?: string;
  /** Turn on the sandbox editing surface. Takes effect inside a `SimulationProvider`. Default `false`; setting `assessmentScenarioId` also turns it on. */
  sandboxEnabled?: boolean;
  /** Id of a built-in sandbox intro to show over the sandbox, e.g. `'sandbox-intro-mtu'`. Only used when the sandbox is on. */
  sandboxIntroId?: string;
  /** Id of a registered scenario whose assessment rubric to run. Turns the sandbox on and defaults `sandboxControlMode` to `'sandbox-owns'`. */
  assessmentScenarioId?: string;
  /** Sandbox panel chrome for iframe embedding: `'compact'` or `'minimal'`. Omit for the full panel. */
  embedMode?: NetlabEmbedMode;
  /** Origin, or list of origins, of the parent window that receives sandbox events by `postMessage`. Omit to post nothing. */
  parentOrigin?: ParentOrigin;
  /**
   * Who owns sandbox edits. `'sandbox-proposes'`: each edit goes to
   * `onSandboxEditProposed` to accept or reject. `'sandbox-owns'`: edits apply
   * at once and `onTopologyChange` is told. Only used when the sandbox is on;
   * with a controlled `topology` it defaults to `'sandbox-proposes'` (with a
   * dev-mode warning).
   */
  sandboxControlMode?: SandboxControlMode;
  /** Milliseconds a proposed sandbox edit waits for accept/reject before it is rejected. Default `5000`. */
  sandboxProposalTimeoutMs?: number;
  /** UI language; the bundled catalogues are `'en'` and `'ja'`. Defaults to the locale of an enclosing netlab i18n provider, else `'en'`. */
  locale?: string;
  /**
   * Crypto used by the simulated protocols: `'auto'` (default; WebCrypto when
   * `crypto.subtle` exists, else a deterministic fake), `'webcrypto'` (throws
   * without `crypto.subtle`), `'fake-deterministic'`, or a `CryptoProvider`.
   */
  cryptoProvider?: CryptoProviderSelection;
  /** Called with the next topology when a sandbox edit is committed in `'sandbox-proposes'` (accepted) or `'sandbox-owns'` mode; `meta.source` says where it came from. */
  onTopologyChange?: ControlledTopologyChangeHandler;
  /** Receives each sandbox edit in `'sandbox-proposes'` mode; call `accept()` or `reject()`. Without it those edits are rejected. */
  onSandboxEditProposed?: SandboxEditProposalHandler;
}

interface UncontrolledNetlabProviderProps {
  /** Leave unset for an uncontrolled provider. */
  topology?: undefined;
  /** Uncontrolled starting topology. Read on the first render only; later changes are ignored. */
  defaultTopology: TopologySnapshot;
  /** Content rendered inside the provider; `NetlabCanvas` and the other netlab components must be descendants. */
  children: ReactNode;
  /** Id of a registered tutorial to run over the simulation. Takes effect inside a `SimulationProvider`. */
  tutorialId?: string;
  /** Turn on the sandbox editing surface. Takes effect inside a `SimulationProvider`. Default `false`; setting `assessmentScenarioId` also turns it on. */
  sandboxEnabled?: boolean;
  /** Id of a built-in sandbox intro to show over the sandbox, e.g. `'sandbox-intro-mtu'`. Only used when the sandbox is on. */
  sandboxIntroId?: string;
  /** Id of a registered scenario whose assessment rubric to run. Turns the sandbox on and defaults `sandboxControlMode` to `'sandbox-owns'`. */
  assessmentScenarioId?: string;
  /** Sandbox panel chrome for iframe embedding: `'compact'` or `'minimal'`. Omit for the full panel. */
  embedMode?: NetlabEmbedMode;
  /** Origin, or list of origins, of the parent window that receives sandbox events by `postMessage`. Omit to post nothing. */
  parentOrigin?: ParentOrigin;
  /**
   * Who owns sandbox edits. `'sandbox-proposes'`: each edit goes to
   * `onSandboxEditProposed` to accept or reject. `'sandbox-owns'`: edits apply
   * at once and `onTopologyChange` is told. Only used when the sandbox is on;
   * with a controlled `topology` it defaults to `'sandbox-proposes'` (with a
   * dev-mode warning).
   */
  sandboxControlMode?: SandboxControlMode;
  /** Milliseconds a proposed sandbox edit waits for accept/reject before it is rejected. Default `5000`. */
  sandboxProposalTimeoutMs?: number;
  /** UI language; the bundled catalogues are `'en'` and `'ja'`. Defaults to the locale of an enclosing netlab i18n provider, else `'en'`. */
  locale?: string;
  /**
   * Crypto used by the simulated protocols: `'auto'` (default; WebCrypto when
   * `crypto.subtle` exists, else a deterministic fake), `'webcrypto'` (throws
   * without `crypto.subtle`), `'fake-deterministic'`, or a `CryptoProvider`.
   */
  cryptoProvider?: CryptoProviderSelection;
  /** Called with the next topology when a sandbox edit is committed in `'sandbox-proposes'` (accepted) or `'sandbox-owns'` mode; `meta.source` says where it came from. */
  onTopologyChange?: ControlledTopologyChangeHandler;
  /** Receives each sandbox edit in `'sandbox-proposes'` mode; call `accept()` or `reject()`. Without it those edits are rejected. */
  onSandboxEditProposed?: SandboxEditProposalHandler;
}

/** Props of {@link NetlabProvider}: pass either a controlled `topology` or an uncontrolled `defaultTopology`. */
export type NetlabProviderProps = ControlledNetlabProviderProps | UncontrolledNetlabProviderProps;

/**
 * Holds a topology and everything computed from it (route tables, spanning
 * tree, hook engine) for the netlab components inside it. Throws when neither
 * `topology` nor `defaultTopology` is given.
 */
export function NetlabProvider({
  topology,
  defaultTopology,
  children,
  tutorialId,
  sandboxEnabled = false,
  sandboxIntroId,
  assessmentScenarioId,
  embedMode,
  parentOrigin,
  sandboxControlMode: sandboxControlModeProp,
  sandboxProposalTimeoutMs = DEFAULT_SANDBOX_PROPOSAL_TIMEOUT_MS,
  locale: localeProp,
  cryptoProvider,
  onTopologyChange,
  onSandboxEditProposed,
}: NetlabProviderProps) {
  const warnedImplicitSandboxModeRef = useRef(false);
  // An explicit `locale` wins. Without one, follow the language of whatever
  // surrounds the provider — a page that has chosen Japanese should not have
  // every lesson inside it reset to English. With nothing surrounding it the
  // inherited value is the i18n default, English, exactly as before.
  const inheritedLocale = useI18n().locale;
  const locale = localeProp ?? inheritedLocale;

  const defaultTopologyRef = useRef<NetworkTopology | null>(null);
  if (defaultTopologyRef.current === null && defaultTopology) {
    defaultTopologyRef.current = { ...defaultTopology, routeTables: new Map() };
  }

  // A topology read from JSON has no `areas` and no `routeTables` (REQ-580).
  const controlledTopology = useMemo(
    () =>
      topology === undefined || (topology.areas && topology.routeTables)
        ? (topology as NetworkTopology | undefined)
        : {
            ...topology,
            areas: topology.areas ?? [],
            routeTables: topology.routeTables ?? new Map(),
          },
    [topology],
  );
  const resolvedTopology = controlledTopology ?? defaultTopologyRef.current;
  if (!resolvedTopology) {
    throw new NetlabError({
      code: 'config/missing-topology',
      message: 'NetlabProvider: either topology or defaultTopology must be provided',
    });
  }

  const hookEngine = useMemo(() => new HookEngine(), []);
  const cryptoSelection = useMemo(() => resolveProviderSync(cryptoProvider), [cryptoProvider]);
  const effectiveSandboxEnabled = sandboxEnabled || assessmentScenarioId !== undefined;
  const effectiveSandboxControlModeProp =
    sandboxControlModeProp ?? (assessmentScenarioId !== undefined ? 'sandbox-owns' : undefined);
  const sandboxControlMode = resolveSandboxControlMode({
    hasControlledTopology: topology !== undefined,
    sandboxEnabled: effectiveSandboxEnabled,
    ...(effectiveSandboxControlModeProp !== undefined
      ? { sandboxControlMode: effectiveSandboxControlModeProp }
      : {}),
    dev:
      (import.meta as ImportMeta & { readonly env?: { readonly DEV?: boolean } }).env?.DEV ?? false,
    warn: (message) => {
      if (warnedImplicitSandboxModeRef.current) return;
      warnedImplicitSandboxModeRef.current = true;
      logger.warn(message);
    },
  });

  // A device whose layer was never imported draws as a plain box and drops
  // packets with no other sign; say which import is missing (REQ-575).
  const { nodes: resolvedNodes, edges: resolvedEdges } = resolvedTopology;
  useEffect(() => {
    if (!isDevelopment()) return;
    warnMissingLayers(resolvedNodes);
    warnTopologyMistakes({ nodes: resolvedNodes, edges: resolvedEdges });
  }, [resolvedNodes, resolvedEdges]);

  const routeTable = useMemo(
    () => protocolRegistry.resolveRouteTable(resolvedTopology),
    [resolvedTopology],
  );

  const stpResult = useMemo(() => computeStp(resolvedTopology), [resolvedTopology]);

  const enrichedTopology = useMemo(
    () => ({
      ...resolvedTopology,
      routeTables: routeTable,
      stpStates: stpResult.ports,
      stpRoot: stpResult.root,
    }),
    [resolvedTopology, routeTable, stpResult],
  );

  const value = useMemo(
    () => ({
      topology: enrichedTopology,
      routeTable,
      areas: resolvedTopology.areas,
      hookEngine,
      ...(tutorialId !== undefined ? { tutorialId } : {}),
      ...(effectiveSandboxEnabled ? { sandboxEnabled: true } : {}),
      ...(sandboxIntroId !== undefined ? { sandboxIntroId } : {}),
      ...(assessmentScenarioId !== undefined ? { assessmentScenarioId } : {}),
      ...(embedMode !== undefined ? { embedMode } : {}),
      ...(parentOrigin !== undefined ? { parentOrigin } : {}),
      ...(sandboxControlMode !== undefined ? { sandboxControlMode } : {}),
      ...(effectiveSandboxEnabled ? { sandboxProposalTimeoutMs } : {}),
      ...(onTopologyChange !== undefined ? { onTopologyChange } : {}),
      ...(onSandboxEditProposed !== undefined ? { onSandboxEditProposed } : {}),
    }),
    [
      enrichedTopology,
      routeTable,
      resolvedTopology.areas,
      hookEngine,
      tutorialId,
      effectiveSandboxEnabled,
      sandboxIntroId,
      assessmentScenarioId,
      embedMode,
      parentOrigin,
      sandboxControlMode,
      sandboxProposalTimeoutMs,
      onTopologyChange,
      onSandboxEditProposed,
    ],
  );

  return (
    <I18nProvider locale={locale}>
      <CryptoContext.Provider value={cryptoSelection}>
        <NetlabContext.Provider value={value}>
          {children}
          {effectiveSandboxEnabled && (
            <Suspense fallback={null}>
              <SandboxNarrationRegion hookEngine={hookEngine} />
            </Suspense>
          )}
        </NetlabContext.Provider>
      </CryptoContext.Provider>
    </I18nProvider>
  );
}
