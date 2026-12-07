import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { NetlabContext } from '../components/NetlabContext';
import {
  DEFAULT_SANDBOX_PROPOSAL_TIMEOUT_MS,
  type TopologyChangeMeta,
} from '../controlled/sandbox-mode';
import { NetlabError } from '../errors';
import { hookEngine as sharedHookEngine } from '../hooks/HookEngine';
import { checkAssessmentConstraints } from '../assessments/constraints';
import type { AssessmentRubric } from '../assessments/types';
import { useSimulation } from '../simulation/SimulationContext';
import type { TopologySnapshot } from '../types/topology';
import { ProposesBridge } from '../controlled/ProposesBridge';
import { TutorialPresenceContext } from '../tutorials/TutorialContext';
import { BranchedSimulationEngine } from './BranchedSimulationEngine';
import { EditSession } from './EditSession';
import { fromEngine } from './SimulationSnapshot';
import type { Edit } from './edits';
import { createShortcutDispatcher } from './shortcuts/dispatcher';
import { shortcutRegistry } from './shortcuts/registry';
import {
  decodeSandboxEdits,
  SANDBOX_URL_ANNOTATION_LIMIT,
  skippedAnnotationUrlEdits,
  updateSandboxSearch,
} from './urlCodec';
import { useSandboxShortcuts } from './useUndoRedo';
import type {
  EdgeRef,
  InterfaceRef,
  NodeRef,
  PacketRef,
  SandboxMode,
  SimulationSnapshot,
} from './types';

export type SandboxDiffFilter = 'route' | 'link' | 'packet' | 'parameter' | 'traffic' | 'all';

export interface SandboxEditorAnchor {
  readonly target: NodeRef | InterfaceRef | EdgeRef | PacketRef;
  readonly anchorElement: HTMLElement;
}

export interface SandboxContextValue {
  readonly mode: SandboxMode;
  readonly fastMode?: boolean;
  readonly session: EditSession;
  readonly engine: BranchedSimulationEngine;
  readonly activeEditor: SandboxEditorAnchor | null;
  readonly diffFilter: SandboxDiffFilter;
  readonly pendingProposalCount?: number;
  readonly pushEdit: (edit: Edit) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly revertAt: (index: number) => void;
  readonly revertToSnapshot: (id: string) => void;
  readonly resetAll: () => void;
  readonly setSession: (session: EditSession) => void;
  readonly setUndoFloor?: (head: number) => void;
  readonly switchMode: (mode: SandboxMode) => void;
  readonly setFastMode?: (enabled: boolean) => void;
  readonly resetBaseline: () => void;
  readonly openEditPopover: (payload: SandboxEditorAnchor) => void;
  readonly closeEditPopover: () => void;
  readonly setDiffFilter: (filter: SandboxDiffFilter) => void;
}

export const SandboxContext = createContext<SandboxContextValue | null>(null);

function toTopologySnapshot(snapshot: SimulationSnapshot): TopologySnapshot {
  return {
    nodes: snapshot.topology.nodes,
    edges: snapshot.topology.edges,
    areas: snapshot.topology.areas,
  };
}

export interface SandboxProviderProps {
  readonly children: ReactNode;
  readonly initialMode?: SandboxMode;
  readonly checkpointEvery?: number;
  readonly enableShortcuts?: boolean;
  readonly assessmentRubric?: AssessmentRubric;
}

export function SandboxProvider({
  children,
  initialMode = 'alpha',
  checkpointEvery,
  enableShortcuts = true,
  assessmentRubric,
}: SandboxProviderProps) {
  const simulation = useSimulation();
  const netlabContext = useContext(NetlabContext);
  const hookEngine = netlabContext?.hookEngine ?? sharedHookEngine;
  const tutorialPresent = useContext(TutorialPresenceContext);
  const initialSnapshotRef = useRef<SimulationSnapshot | null>(null);
  const initialSessionRef = useRef<EditSession | null>(null);
  const shortcutRootRef = useRef<HTMLElement | null>(null);
  const undoFloorRef = useRef(0);

  if (!initialSnapshotRef.current) {
    initialSnapshotRef.current = fromEngine(simulation.engine);
  }

  if (!initialSessionRef.current) {
    initialSessionRef.current = decodeSandboxEdits(window.location.search).reduce(
      (current, edit) => current.push(edit),
      EditSession.empty(),
    );
  }

  const [session, setSessionState] = useState(
    () => initialSessionRef.current ?? EditSession.empty(),
  );
  const [fastMode, setFastModeState] = useState(false);
  const sessionRef = useRef(session);
  const [pendingProposalCount, setPendingProposalCount] = useState(0);
  const [activeEditor, setActiveEditor] = useState<SandboxEditorAnchor | null>(null);
  const [diffFilter, setDiffFilter] = useState<SandboxDiffFilter>('all');
  const [engine, setEngine] = useState(() => {
    const next = new BranchedSimulationEngine(initialSnapshotRef.current as SimulationSnapshot, {
      mode: initialMode,
      hookEngine,
      ...(checkpointEvery !== undefined ? { checkpointEvery } : {}),
    });
    const initialSession = initialSessionRef.current;
    if (initialSession && initialSession.size() > 0) {
      next.applyEdits(initialSession);
    }
    return next;
  });
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!tutorialPresent) return;

    throw new NetlabError({
      code: 'sandbox/tutorial-conflict',
      message:
        'SandboxProvider cannot mount under TutorialProvider; see docs/ui/sandbox.md#tutorial-conflict',
      context: {
        message:
          'SandboxProvider cannot mount under TutorialProvider; see docs/ui/sandbox.md#tutorial-conflict',
      },
    });
  }, [tutorialPresent]);

  useEffect(() => engine.subscribe(() => setVersion((current) => current + 1)), [engine]);

  const proposalBridge = useMemo(
    () =>
      new ProposesBridge({
        timeoutMs: netlabContext?.sandboxProposalTimeoutMs ?? DEFAULT_SANDBOX_PROPOSAL_TIMEOUT_MS,
        onPendingChange: setPendingProposalCount,
      }),
    [netlabContext?.sandboxProposalTimeoutMs],
  );

  useEffect(() => () => proposalBridge.clear(), [proposalBridge]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    for (const edit of skippedAnnotationUrlEdits(session.edits)) {
      void hookEngine.emit('sandbox:url-overflow', {
        edit,
        reason: 'annotation-too-long',
        limit: SANDBOX_URL_ANNOTATION_LIMIT,
      });
    }
    const nextSearch = updateSandboxSearch(window.location.search, session.edits);
    const currentSearch = window.location.search;
    if (nextSearch === currentSearch) {
      return;
    }
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${nextSearch}${window.location.hash}`,
    );
  }, [hookEngine, session]);

  useEffect(
    () => () => {
      engine.dispose();
    },
    [engine],
  );

  const commitSession = useCallback(
    (nextSession: EditSession) => {
      sessionRef.current = nextSession;
      setSessionState(nextSession);
      engine.applyEdits(nextSession);
    },
    [engine],
  );

  const publishTopologyChange = useCallback(
    (nextSession: EditSession, source: TopologyChangeMeta['source']) => {
      if (!netlabContext?.onTopologyChange) return;
      const nextSnapshot = nextSession.apply(engine.root);
      netlabContext.onTopologyChange(toTopologySnapshot(nextSnapshot), { source });
    },
    [engine, netlabContext],
  );

  const commitEdit = useCallback(
    (edit: Edit, topologyChangeSource?: TopologyChangeMeta['source']) => {
      const current = sessionRef.current;
      const evictedCount = Math.max(0, current.head + 1 - EditSession.MAX_HISTORY);
      const next = current.push(edit);
      commitSession(next);
      if (topologyChangeSource !== undefined) {
        publishTopologyChange(next, topologyChangeSource);
      }
      if (evictedCount > 0) {
        void hookEngine.emit('sandbox:history-evicted', { count: evictedCount });
      }
      void hookEngine.emit('sandbox:edit-applied', { edit });
    },
    [commitSession, hookEngine, publishTopologyChange],
  );

  const replaceSession = useCallback(
    (nextSession: EditSession) => {
      undoFloorRef.current = 0;
      setActiveEditor(null);
      setDiffFilter('all');
      commitSession(nextSession);
    },
    [commitSession],
  );

  const pushEdit = useCallback(
    (edit: Edit) => {
      const current = sessionRef.current;
      const violation = assessmentRubric
        ? checkAssessmentConstraints(assessmentRubric, edit, current)
        : null;
      if (violation) {
        void hookEngine.emit('sandbox:edit-rejected', {
          edit,
          reason: violation.reason,
          constraint: violation.constraint,
        });
        return;
      }

      if (netlabContext?.sandboxControlMode === 'sandbox-proposes') {
        if (!netlabContext.onSandboxEditProposed) {
          void hookEngine.emit('sandbox:edit-rejected', {
            edit,
            reason: 'controlled-missing-callback',
          });
          return;
        }

        const proposal = proposalBridge.propose(edit, {
          accept: (acceptedEdit) => commitEdit(acceptedEdit, 'sandbox'),
          reject: (rejectedEdit, reason) => {
            void hookEngine.emit('sandbox:edit-rejected', {
              edit: rejectedEdit,
              reason: reason === 'timeout' ? 'controlled-timeout' : 'controlled-rejected',
            });
          },
          timeout: (timedOutEdit) => {
            void hookEngine.emit('sandbox:proposal-timeout', { edit: timedOutEdit });
          },
        });
        netlabContext.onSandboxEditProposed(proposal);
        return;
      }

      commitEdit(
        edit,
        netlabContext?.sandboxControlMode === 'sandbox-owns' ? 'sandbox-informational' : undefined,
      );
    },
    [assessmentRubric, commitEdit, hookEngine, netlabContext, proposalBridge],
  );

  const undo = useCallback(() => {
    const current = sessionRef.current;
    if (!current.canUndo() || current.head <= undoFloorRef.current) {
      void hookEngine.emit('sandbox:undo-blocked', { head: current.head });
      return;
    }

    const edit = current.backing[current.head - 1];
    if (!edit) return;

    const next = current.undo();
    commitSession(next);
    void hookEngine.emit('sandbox:edit-undone', { edit, head: next.head });
  }, [commitSession, hookEngine]);

  const redo = useCallback(() => {
    const current = sessionRef.current;
    if (!current.canRedo()) {
      return;
    }

    const edit = current.backing[current.head];
    if (!edit) return;

    const next = current.redo();
    commitSession(next);
    void hookEngine.emit('sandbox:edit-redone', { edit, head: next.head });
  }, [commitSession, hookEngine]);

  const revertAt = useCallback(
    (index: number) => {
      const current = sessionRef.current;
      const edit = current.backing[index];
      const next = current.revertAt(index);
      if (next === current || !edit) {
        return;
      }

      commitSession(next);
      void hookEngine.emit('sandbox:edit-reverted', { edit, head: next.head });
    },
    [commitSession, hookEngine],
  );

  const revertToSnapshot = useCallback(
    (id: string) => {
      const snapshot = engine.snapshot.snapshotRegistry.find((entry) => entry.id === id);
      if (!snapshot) {
        throw new NetlabError({
          code: 'invariant/not-found',
          message: `[netlab] snapshot not found: ${id}`,
          context: { id },
        });
      }

      const current = sessionRef.current;
      const next = current.goToHead(snapshot.editIndex);
      if (next === current) {
        return;
      }

      commitSession(next);
      void hookEngine.emit('sandbox:snapshot-reverted', { id, head: next.head });
    },
    [commitSession, engine, hookEngine],
  );

  const switchMode = useCallback(
    (mode: SandboxMode) => {
      engine.switchMode(mode);
      void hookEngine.emit('sandbox:mode-changed', { mode });
      setVersion((current) => current + 1);
    },
    [engine, hookEngine],
  );

  const setFastMode = useCallback(
    (enabled: boolean) => {
      setFastModeState(enabled);
      engine.setTraceDetailLevel(enabled ? 'metadata-only' : 'full');
      setVersion((current) => current + 1);
    },
    [engine],
  );

  const resetAll = useCallback(() => {
    const snapshot = initialSnapshotRef.current;
    if (!snapshot) return;

    const count = sessionRef.current.size();
    const emptySession = EditSession.empty();
    sessionRef.current = emptySession;
    setSessionState(emptySession);
    undoFloorRef.current = 0;
    setActiveEditor(null);
    setDiffFilter('all');
    setEngine((current) => {
      const next = new BranchedSimulationEngine(snapshot, {
        mode: current.mode,
        traceDetailLevel: fastMode ? 'metadata-only' : 'full',
        hookEngine,
        ...(checkpointEvery !== undefined ? { checkpointEvery } : {}),
      });
      current.dispose();
      return next;
    });
    setVersion((current) => current + 1);
    void hookEngine.emit('sandbox:reset-all', { count });
  }, [checkpointEvery, fastMode, hookEngine]);

  const setUndoFloor = useCallback((head: number) => {
    undoFloorRef.current = Math.max(0, Math.floor(head));
  }, []);

  const resetBaseline = useCallback(() => {
    resetAll();
  }, [resetAll]);

  useSandboxShortcuts({
    enabled: enableShortcuts,
    rootRef: shortcutRootRef,
    undo,
    redo,
  });

  useEffect(() => {
    if (!enableShortcuts) return undefined;

    const unregisters = [
      shortcutRegistry.register({
        key: 'Escape',
        description: 'Close popover / modal',
        action: () => setActiveEditor(null),
      }),
      shortcutRegistry.register({
        key: 'Shift+C',
        description: 'Toggle compare mode',
        action: () => switchMode(engine.mode === 'beta' ? 'alpha' : 'beta'),
      }),
      shortcutRegistry.register({
        key: 'Cmd+Z',
        description: 'Undo',
        action: undo,
      }),
      shortcutRegistry.register({
        key: 'Cmd+Shift+Z',
        description: 'Redo',
        action: redo,
      }),
    ];

    const stopDispatcher = createShortcutDispatcher();

    return () => {
      stopDispatcher();
      for (const unregister of unregisters) unregister();
    };
  }, [enableShortcuts, engine, redo, switchMode, undo]);

  const mode = engine.mode;
  const value = useMemo<SandboxContextValue>(
    () => ({
      mode,
      fastMode,
      session,
      engine,
      activeEditor,
      diffFilter,
      pendingProposalCount,
      pushEdit,
      undo,
      redo,
      revertAt,
      revertToSnapshot,
      resetAll,
      setSession: replaceSession,
      setUndoFloor,
      switchMode,
      setFastMode,
      resetBaseline,
      openEditPopover: setActiveEditor,
      closeEditPopover: () => setActiveEditor(null),
      setDiffFilter,
    }),
    [
      activeEditor,
      diffFilter,
      engine,
      fastMode,
      mode,
      pendingProposalCount,
      pushEdit,
      redo,
      resetAll,
      resetBaseline,
      replaceSession,
      revertAt,
      revertToSnapshot,
      setUndoFloor,
      setFastMode,
      session,
      switchMode,
      undo,
    ],
  );

  return (
    <SandboxContext.Provider value={value}>
      <span ref={shortcutRootRef} style={{ display: 'contents' }}>
        {children}
      </span>
    </SandboxContext.Provider>
  );
}

export function useSandbox(): SandboxContextValue {
  const context = useContext(SandboxContext);
  if (!context) {
    throw new NetlabError({
      code: 'sandbox/missing-provider',
      message: '[netlab] useSandbox must be used within <SandboxProvider>',
    });
  }

  return context;
}
