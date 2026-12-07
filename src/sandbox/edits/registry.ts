import { hookEngine as sharedHookEngine, type HookEngine } from '../../hooks/HookEngine';
import type { EditKind, SandboxReducer } from './types';

let rejectionHookEngine: HookEngine = sharedHookEngine;

/**
 * Runs `apply` with rejections raised by reducers emitted on `hookEngine`
 * (a provider's engine) instead of the module singleton. Reducers are
 * synchronous, so the engine is in effect exactly while they run.
 */
export function withRejectionHookEngine<T>(hookEngine: HookEngine, apply: () => T): T {
  const previous = rejectionHookEngine;
  rejectionHookEngine = hookEngine;
  try {
    return apply();
  } finally {
    rejectionHookEngine = previous;
  }
}

/** The engine reducer rejections are emitted on right now. */
export function currentRejectionHookEngine(): HookEngine {
  return rejectionHookEngine;
}

type ReducerMap = Map<EditKind, SandboxReducer>;

const reducers: ReducerMap = new Map();

export const PLACEHOLDER_EDIT_KINDS = Object.freeze([] satisfies readonly EditKind[]);

export function emitRejected(
  edit: unknown,
  reason: 'unknown-kind' | 'not-paused' | 'validation-failed' | 'plugin-error' = 'unknown-kind',
): void {
  void rejectionHookEngine.emit('sandbox:edit-rejected', {
    edit,
    reason,
  });
}

export function registerReducer<K extends EditKind>(kind: K, reducer: SandboxReducer<K>): void {
  if (reducers.has(kind)) {
    throw new Error(`duplicate registration for sandbox edit reducer: ${kind}`);
  }

  reducers.set(kind, reducer as unknown as SandboxReducer);
}

export function getReducer(kind: string): SandboxReducer | null {
  return reducers.get(kind as EditKind) ?? null;
}

export function registeredKinds(): EditKind[] {
  return [...reducers.keys()];
}

export function isEditWithKind<K extends EditKind>(
  kind: K,
): (value: unknown) => value is Extract<import('./types').Edit, { readonly kind: K }> {
  return (value: unknown): value is Extract<import('./types').Edit, { readonly kind: K }> =>
    typeof value === 'object' && value !== null && 'kind' in value && value.kind === kind;
}
