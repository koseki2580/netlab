/**
 * The packet of a lesson that draws its own small diagram instead of the
 * simulator's canvas (REQ-729): it moves for a moment after a send, and the
 * lesson keeps every outcome back until it has stopped. With reduced motion
 * it is placed at once.
 */
import { useEffect, useState } from 'react';
import { useT } from '../localeContext';

/** How long a lesson's packet takes to cross its diagram, ms. */
export const FLIGHT_MS = 1400;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * How far the packet of send `run` has got, 0 to 1, and whether it still
 * moves. `run` names the send (null: nothing sent); a new run starts again
 * from 0.
 */
export function useFlight(
  run: number | null,
  ms: number = FLIGHT_MS,
): { moving: boolean; progress: number } {
  const [state, setState] = useState<{ run: number | null; progress: number }>({
    run: null,
    progress: 0,
  });
  useEffect(() => {
    if (run === null) return undefined;
    if (reducedMotion() || ms <= 0) {
      setState({ run, progress: 1 });
      return undefined;
    }
    const started = Date.now();
    setState({ run, progress: 0 });
    const timer = setInterval(() => {
      const progress = Math.min(1, (Date.now() - started) / ms);
      setState({ run, progress });
      if (progress >= 1) clearInterval(timer);
    }, 40);
    return () => clearInterval(timer);
  }, [run, ms]);
  if (run === null) return { moving: false, progress: 0 };
  const progress = state.run === run ? state.progress : 0;
  return { moving: progress < 1, progress };
}

export interface ChainNode {
  readonly id: string;
  readonly label: string;
  /** A second, smaller line under the label (an address, an MTU). */
  readonly note?: string;
}

const W = 360;
const H = 92;

/**
 * Devices in a row and the packet going along `path` (indexes into `nodes`).
 * With `dropped` the packet stops at the last place of the path with a ✗.
 */
export function FlightChain({
  testId,
  nodes,
  path,
  progress,
  moving,
  dropped = false,
  label,
}: {
  testId: string;
  nodes: readonly ChainNode[];
  path: readonly number[];
  progress: number;
  moving: boolean;
  dropped?: boolean;
  /** What the packet is, written beside it (e.g. "DISCOVER"). */
  label?: string;
}) {
  const t = useT();
  const x = (index: number) => 46 + (index * (W - 92)) / Math.max(1, nodes.length - 1);
  const legs = Math.max(1, path.length - 1);
  const along = progress * legs;
  const leg = Math.min(legs - 1, Math.floor(along));
  const from = path[leg] ?? 0;
  const to = path[leg + 1] ?? from;
  const packetX = path.length < 2 ? x(from) : x(from) + (x(to) - x(from)) * (along - leg);
  const at = nodes[path[path.length - 1] ?? 0];
  const stopped = !moving && progress >= 1;
  return (
    <svg
      data-testid={testId}
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', maxWidth: 520, display: 'block' }}
      role="img"
      aria-label={t(
        `${nodes.map((node) => node.label).join(' — ')}${stopped ? (dropped ? `; the packet stopped at ${at?.label}` : `; the packet reached ${at?.label}`) : ''}`,
        `${nodes.map((node) => node.label).join(' — ')}${stopped ? (dropped ? `。パケットは ${at?.label} で止まった` : `。パケットは ${at?.label} に届いた`) : ''}`,
      )}
    >
      <line
        x1={x(0)}
        x2={x(nodes.length - 1)}
        y1={30}
        y2={30}
        stroke="var(--netlab-border-strong)"
        strokeWidth={2}
      />
      {nodes.map((node, index) => (
        <g key={node.id}>
          <rect
            x={x(index) - 42}
            y={18}
            width={84}
            height={24}
            rx={5}
            fill="var(--netlab-bg-surface)"
            stroke="var(--netlab-text-secondary)"
          />
          <text
            x={x(index)}
            y={34}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="var(--netlab-text-primary)"
          >
            {node.label}
          </text>
          {node.note ? (
            <text
              x={x(index)}
              y={58}
              textAnchor="middle"
              fontSize={11}
              fill="var(--netlab-text-secondary)"
            >
              {node.note}
            </text>
          ) : null}
        </g>
      ))}
      {path.length > 0 && progress > 0 ? (
        <g
          data-testid={`${testId}-packet`}
          data-moving={String(moving)}
          data-at={stopped ? at?.id : ''}
        >
          <circle
            cx={packetX}
            cy={10}
            r={7}
            fill={stopped && dropped ? 'var(--netlab-accent-red)' : 'var(--netlab-accent-cyan)'}
          />
          {stopped && dropped ? (
            <text
              x={packetX}
              y={14}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill="var(--netlab-bg-primary)"
            >
              ✗
            </text>
          ) : null}
          {label ? (
            <text
              x={Math.min(Math.max(packetX, 40), W - 40)}
              y={80}
              textAnchor="middle"
              fontSize={11}
              fontFamily="monospace"
              fill="var(--netlab-text-primary)"
            >
              {label}
            </text>
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}

/**
 * Bring a lesson's diagram into view as its packet leaves, so on a phone the
 * learner watches the packet rather than the button (REQ-730).
 */
export function showDiagram(testId: string): void {
  setTimeout(() => {
    document
      .querySelector(`[data-testid="${testId}"]`)
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, 0);
}
