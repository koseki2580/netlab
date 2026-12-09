import { useContext } from 'react';
import type { SandboxContextValue } from './SandboxContext';
import { SandboxContext, useSandbox } from './sandboxContextObject';

export { useSandbox };

export function useSandboxOrNull(): SandboxContextValue | null {
  return useContext(SandboxContext);
}
