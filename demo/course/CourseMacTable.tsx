import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PacketTrace } from '../../src/types/simulation';
import { labelOf } from './courseDiagram';
import { switchLearning, type LearnedRow } from './coursePredict';
import type { CourseLocale, CourseStep } from './courseSteps';
import type { TravelPhase } from './usePacketTravel';

const COPY: Record<
  CourseLocale,
  { title: string; empty: string; row: (n: number, host: string) => string }
> = {
  en: {
    title: 'Switch’s MAC table',
    empty: '(empty)',
    row: (n, host) => `port ${n} (${host})`,
  },
  ja: {
    title: 'スイッチの MAC テーブル',
    empty: '（空）',
    row: (n, host) => `ポート${n}（${host} 側）`,
  },
};

/**
 * How far the current send has got, as far as the switch is concerned: 1 once
 * the question has crossed it (a bubble shows at a device other than the
 * sender), 2 once the answer has left the device that gave it (those bubbles
 * are gone again), 3 once the packet has come to rest.
 */
function useProgress(
  diagram: RefObject<HTMLElement | null>,
  run: number,
  from: string,
  phase: TravelPhase,
): number {
  const [progress, setProgress] = useState({ run, level: 0 });
  useEffect(() => {
    setProgress({ run, level: 0 });
    const root = diagram.current;
    if (!root || run < 0 || typeof MutationObserver !== 'function') return undefined;
    let level = 0;
    const check = () => {
      const bubbles = Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid="canvas-stop-bubble"]'),
      );
      const away = bubbles.some((bubble) => bubble.getAttribute('data-at') !== from);
      const next = level === 0 && away ? 1 : level === 1 && !away ? 2 : level;
      if (next !== level) {
        level = next;
        setProgress({ run, level });
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(root, { subtree: true, childList: true });
    return () => observer.disconnect();
  }, [diagram, run, from]);
  if (progress.run !== run) return phase === 'arrived' ? 3 : 0;
  return phase === 'arrived' ? 3 : progress.level;
}

const NEEDS: Record<LearnedRow['teacher'], number> = { question: 1, answer: 2, packet: 3 };

/** Where the switch box is drawn, in the diagram's own coordinates. */
function useSwitchBox(
  diagram: RefObject<HTMLElement | null>,
  table: RefObject<HTMLElement | null>,
  switchId: string,
) {
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    let frame = 0;
    let last = '';
    // The canvas pans, zooms and refits on its own; following it each frame
    // keeps the table under the box it belongs to.
    const follow = () => {
      const root = diagram.current;
      const node = root?.querySelector<HTMLElement>(
        `[data-id="${switchId}"] [data-testid="topology-node"]`,
      );
      if (root && node) {
        const outer = root.getBoundingClientRect();
        const inner = node.getBoundingClientRect();
        // Its right edge under the switch's right edge, never past the left.
        const width = table.current?.offsetWidth ?? 0;
        const next = {
          left: Math.max(4, inner.right - outer.left - width),
          top: inner.bottom - outer.top + 6,
        };
        const key = `${Math.round(next.left)}:${Math.round(next.top)}`;
        if (key !== last) {
          last = key;
          setBox(next);
        }
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [diagram, table, switchId]);
  return box;
}

/**
 * The switch's MAC table, drawn just under the switch and filled as the frames
 * that teach it pass (REQ-587). It hangs to the left of the switch's right
 * edge, into the corner of step 3's diagram that holds no device.
 */
export function CourseMacTable({
  step,
  traces,
  diagram,
  phase,
  locale,
  narrow,
}: {
  step: CourseStep;
  traces: readonly PacketTrace[];
  diagram: RefObject<HTMLElement | null>;
  phase: TravelPhase;
  locale: CourseLocale;
  narrow: boolean;
}) {
  const switchId = step.macTable?.switchId ?? '';
  const ui = COPY[locale];
  const rows = useMemo(() => switchLearning(step, traces), [step, traces]);
  const run = traces.length - 1;
  const level = useProgress(diagram, run, step.from, phase);
  const shown = rows.filter((row) => row.run < run || level >= NEEDS[row.teacher]);
  const ref = useRef<HTMLTableElement>(null);
  const box = useSwitchBox(diagram, ref, switchId);
  if (!switchId) return null;
  return (
    <table
      ref={ref}
      data-testid="course-mac-table"
      data-rows={shown.length}
      style={{
        position: 'absolute',
        zIndex: 2,
        visibility: box ? 'visible' : 'hidden',
        left: box?.left ?? 0,
        top: box?.top ?? 0,
        borderCollapse: 'collapse',
        background: 'var(--netlab-bg-elevated)',
        border: '1px solid var(--netlab-border)',
        borderRadius: 6,
        fontFamily: 'monospace',
        fontSize: narrow ? 10 : 11,
        lineHeight: 1.35,
        color: 'var(--netlab-text-primary)',
        pointerEvents: 'none',
      }}
    >
      <caption
        style={{
          captionSide: 'top',
          textAlign: 'left',
          fontWeight: 700,
          fontSize: narrow ? 10 : 11,
          padding: '0 0 2px',
          color: 'var(--netlab-text-primary)',
          whiteSpace: 'nowrap',
        }}
      >
        {ui.title}
      </caption>
      <tbody>
        {shown.length === 0 ? (
          <tr>
            <td colSpan={2} style={{ padding: '2px 6px', color: 'var(--netlab-text-secondary)' }}>
              {ui.empty}
            </td>
          </tr>
        ) : (
          shown.map((row) => (
            <tr key={row.mac} data-testid="course-mac-row" data-mac={row.mac} data-port={row.port}>
              <td style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>{row.mac}</td>
              <td style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>
                {ui.row(row.port, labelOf(step, row.host, locale))}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
