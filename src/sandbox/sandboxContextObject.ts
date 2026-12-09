import { createContext, useContext } from 'react';
import { NetlabError } from '../errors';
import type { SandboxContextValue } from './SandboxContext';

/**
 * The sandbox context object and its hook, apart from `SandboxProvider`: the
 * canvas and the detail panels read it in every app, while the provider (edit
 * session, branched engine, tutorials, assessments) loads only with a lesson.
 */
export const SandboxContext = createContext<SandboxContextValue | null>(null);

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
