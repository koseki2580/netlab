import { Suspense, lazy, useMemo, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import type { SimulatorCanvasProps } from './canvasEngine';

/**
 * The simulator's graph engine, loaded on demand.
 *
 * The lazy boundary is not decoration: maxGraph is ~112 kB gzip, and drawing it
 * into whatever chunk holds the simulation context makes every consumer of that
 * context pay for the engine whether or not they ever show a canvas. The editor
 * engine is split the same way, so both share one downloaded copy.
 *
 * On a server the engine is not rendered at all (REQ-570): it draws into DOM
 * elements, and a streaming server renderer resolves the lazy import before it
 * sends the page, so rendering it there threw "document is not defined". The
 * client's hydration pass renders the same empty host, then the engine.
 */
const noSubscription = () => () => {};

export function SimulatorMaxGraph({
  importInner = () => import('./SimulatorMaxGraphInner'),
  ...props
}: SimulatorCanvasProps & {
  /** Seam for tests to simulate a failing chunk; never set by consumers. */
  importInner?: () => Promise<{ default: (p: SimulatorCanvasProps) => React.ReactNode }>;
}) {
  const { t } = useI18n();
  // false on the server and while hydrating its markup; true once in a browser.
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [attempt, setAttempt] = useState(0);
  const Inner = useMemo(() => {
    void attempt;
    return lazy(importInner);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a retry must mint a new lazy
  }, [attempt]);

  return (
    <LazyPanelBoundary
      onRetry={() => setAttempt((value) => value + 1)}
      heading={t('simulation.canvasLoad.heading')}
      body={t('simulation.canvasLoad.body')}
      retryLabel={t('simulation.canvasLoad.retry')}
    >
      {/* No boundary in the server's markup: an update reaching a boundary
          React has not hydrated yet would throw its markup away. */}
      {inBrowser ? (
        <Suspense fallback={null}>
          <Inner {...props} />
        </Suspense>
      ) : null}
    </LazyPanelBoundary>
  );
}
