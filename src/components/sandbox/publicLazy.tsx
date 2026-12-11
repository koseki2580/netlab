import {
  Suspense,
  createElement,
  lazy,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { useI18n } from '../../i18n/useI18n';
import { LazyPanelBoundary } from '../LazyPanelBoundary';

/**
 * The sandbox components as the package root exports them, each loaded on
 * first render (REQ-579). Exported statically, their code landed in the chunk
 * the root shares with the simulation's learning surfaces, and an app that
 * rendered only `NetlabApp` downloaded the whole sandbox up front. Names and
 * props are unchanged; only the loading is.
 *
 * A failed chunk shows the shared retry panel instead of throwing into the
 * consumer's app, as the lazy editor does.
 */
function lazyPublic<P extends object>(
  load: () => Promise<ComponentType<P>>,
): (props: P) => ReactNode {
  const importInner = async () => ({ default: await load() });
  // One shared lazy for the first attempt, so a component rendered again after
  // its chunk has loaded renders synchronously instead of suspending again.
  const InitialInner = lazy(importInner);

  return function LazyPublicComponent(props: P) {
    const { t } = useI18n();
    const [attempt, setAttempt] = useState(0);
    const Inner = useMemo(
      () => (attempt === 0 ? InitialInner : lazy(importInner)),
      [attempt],
    ) as unknown as ComponentType<P>;

    return (
      <LazyPanelBoundary
        onRetry={() => setAttempt((value) => value + 1)}
        heading={t('simulation.learningSurfaceLoad.heading')}
        body={t('simulation.learningSurfaceLoad.body')}
        retryLabel={t('simulation.learningSurfaceLoad.retry')}
      >
        <Suspense fallback={null}>{createElement(Inner, props)}</Suspense>
      </LazyPanelBoundary>
    );
  };
}

/** The sandbox panel: edit list, parameters, traffic and assessment tabs. Loaded on first render. */
export const SandboxPanel = lazyPublic(async () => (await import('./SandboxPanel')).SandboxPanel);
/** Side-by-side baseline and what-if canvases. Loaded on first render. */
export const BeforeAfterView = lazyPublic(
  async () => (await import('./BeforeAfterView')).BeforeAfterView,
);
/** Timeline of the sandbox's what-if trace against its baseline. Loaded on first render. */
export const DiffTimeline = lazyPublic(async () => (await import('./DiffTimeline')).DiffTimeline);
/** Popover that hosts a sandbox edit form next to its anchor. Loaded on first render. */
export const EditPopover = lazyPublic(async () => (await import('./EditPopover')).EditPopover);
