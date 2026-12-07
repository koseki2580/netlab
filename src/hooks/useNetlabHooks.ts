import { useMemo } from 'react';
import { useNetlabContext } from '../components/NetlabContext';

/**
 * `on` and `emit` of the enclosing `NetlabProvider`'s hook engine. Both keep
 * their identity across renders, so `useEffect(() => on(...), [on])`
 * subscribes once.
 */
export function useNetlabHooks() {
  const { hookEngine } = useNetlabContext();
  return useMemo(
    () => ({
      on: hookEngine.on.bind(hookEngine),
      emit: hookEngine.emit.bind(hookEngine),
    }),
    [hookEngine],
  );
}
