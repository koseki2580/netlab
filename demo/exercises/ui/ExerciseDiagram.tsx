import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { NetlabCanvas } from '../../../src/components/NetlabCanvas';
import { NetlabProvider } from '../../../src/components/NetlabProvider';
import { useNetlabUI } from '../../../src/components/NetlabUIContext';
import { extractPathEdgeIds } from '../../../src/simulation/extractPathEdgeIds';
import { SimulationProvider, useSimulation } from '../../../src/simulation/SimulationContext';
import type { PacketTrace } from '../../../src/types/simulation';
import type { NetworkTopology, TopologySnapshot } from '../../../src/types/topology';
import { I18nProvider } from '../../../src/i18n/I18nProvider';
import { usePhoneTopology } from '../../components/LessonPanel';
import { cablePressed, type CableInReach } from './cablePress';
import { diagramWords, shownTrace } from './replayShown';
import { exercisePhonePlaces } from './exercisePhoneLayout';
import {
  diagramLegendLines,
  diagramNotesCss,
  diagramNotesLines,
  noAddressNote,
} from './diagramNotes';

/** A trace the grader produced, to be shown on the diagram. `run` tells two presses apart. */
export interface DiagramReplay {
  readonly trace: PacketTrace;
  readonly run: number;
}

/** Slower than the library's own autoplay: a beginner has to be able to follow the dot. */
export const REPLAY_STEP_MS = 700;

const SCOPE = '[data-exercise-diagram]';
const NODE = '[data-testid="topology-node"]';

/**
 * Plays the grader's own trace on the canvas. Nothing is sent again: the trace
 * is loaded into the page's engine as its current trace and stepped through,
 * so what the learner watches is exactly what was graded.
 */
function ReplayDriver({ replay }: { replay: DiagramReplay | null }) {
  const { engine } = useSimulation();
  useEffect(() => {
    if (!replay) return undefined;
    engine.setState({
      ...engine.getState(),
      status: 'paused',
      traces: [replay.trace],
      currentTraceId: replay.trace.packetId,
      currentStep: -1,
      activeEdgeIds: [],
      activePathEdgeIds: extractPathEdgeIds(replay.trace),
      selectedHop: null,
      selectedPacket: null,
    });
    engine.play(REPLAY_STEP_MS);
    return () => engine.pause();
  }, [engine, replay]);
  return null;
}

/** What the learner pressed on the diagram. */
export type DiagramPick =
  | { readonly kind: 'node'; readonly id: string }
  | { readonly kind: 'link'; readonly id: string };

/**
 * Keeps the library's detail panels shut. A press on a device or a cable
 * selects it in the canvas, and the canvas answers a selection with its expert
 * panel (MTU, QoS, DSCP), which covered the picture and shifted the page. Here
 * the selection is taken back before it is painted, and the page is told what
 * was pressed instead.
 */
function SelectionGuard({ onPick }: { onPick: ((pick: DiagramPick) => void) | undefined }) {
  const { selectedNodeId, setSelectedNodeId, selectedEdgeId, setSelectedEdgeId } = useNetlabUI();
  const report = useRef(onPick);
  report.current = onPick;
  useLayoutEffect(() => {
    if (selectedNodeId !== null) {
      setSelectedNodeId(null);
      report.current?.({ kind: 'node', id: selectedNodeId });
    }
  }, [selectedNodeId, setSelectedNodeId]);
  useLayoutEffect(() => {
    if (selectedEdgeId !== null && selectedEdgeId !== undefined) {
      setSelectedEdgeId?.(null);
      report.current?.({ kind: 'link', id: selectedEdgeId });
    }
  }, [selectedEdgeId, setSelectedEdgeId]);
  return null;
}

/** Half the width of the band around a cable in which a press counts as a press on it. */
const CABLE_REACH_PX = 14;
/** A finger that moved further than this was scrolling, not pressing. */
const TAP_SLOP_PX = 10;

/** The cable a press at a point on the screen is taken for; null when none is within reach. */
function cableNear(
  root: HTMLElement,
  x: number,
  y: number,
  down: ReadonlySet<string>,
): string | null {
  const inReach: CableInReach[] = [];
  for (const group of root.querySelectorAll<SVGGElement>('g.netlab-edge[data-edge-id]')) {
    const id = group.getAttribute('data-edge-id');
    const path = group.querySelector('path');
    const matrix = path?.getScreenCTM?.();
    if (!id || !path || !matrix || typeof path.getTotalLength !== 'function') continue;
    const length = path.getTotalLength();
    const steps = Math.max(1, Math.ceil(length / 3));
    let nearest = Infinity;
    for (let step = 0; step <= steps; step += 1) {
      const point = path.getPointAtLength((length * step) / steps);
      const px = point.x * matrix.a + point.y * matrix.c + matrix.e;
      const py = point.x * matrix.b + point.y * matrix.d + matrix.f;
      nearest = Math.min(nearest, Math.hypot(px - x, py - y));
    }
    if (nearest <= CABLE_REACH_PX) inReach.push({ id, distance: nearest, down: down.has(id) });
  }
  return cablePressed(inReach);
}

/**
 * Presses on cables, taken before the canvas sees them.
 *
 * The canvas draws a cable with a 9px line to press, measured in the picture's
 * own units: on a phone that is a few pixels. And a finger on it did not
 * select the cable (a mouse did): the canvas showed its editor's handles on it
 * instead and the red dashes were gone. So a press that lands within reach of
 * a cable, and not on a device, is answered here and never reaches the
 * canvas: `onPick` is told, with a mouse and with a finger alike.
 */
function useCablePresses(
  root: RefObject<HTMLDivElement>,
  onPick: ((pick: DiagramPick) => void) | undefined,
  /** The cables that are unplugged now: they win a press (`cablePressed`). */
  downIds: ReadonlySet<string>,
) {
  const report = useRef(onPick);
  report.current = onPick;
  const unplugged = useRef(downIds);
  unplugged.current = downIds;
  useEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    let pressed: { id: string; x: number; y: number; lifted?: boolean } | null = null;

    const pointOf = (event: Event): { x: number; y: number } | null => {
      const touch = (event as TouchEvent).changedTouches?.[0];
      if (touch) return { x: touch.clientX, y: touch.clientY };
      const { clientX, clientY } = event as MouseEvent;
      return typeof clientX === 'number' ? { x: clientX, y: clientY } : null;
    };
    const down = (event: Event) => {
      const point = pointOf(event);
      const target = event.target as Element | null;
      // The first event of a press decides; the ones that follow it (a touch
      // is followed by pointer and mouse events) only ask whether to pass.
      if (event.type === 'pointerdown' || pressed === null) {
        // "On a device" means inside its box. The notes drawn under a box belong
        // to it too, and they hang over the cables beside it.
        const box = target?.closest?.(NODE)?.getBoundingClientRect();
        const onDevice =
          box !== undefined &&
          point !== null &&
          point.x >= box.left &&
          point.x <= box.right &&
          point.y >= box.top &&
          point.y <= box.bottom;
        const id =
          point && !onDevice ? cableNear(element, point.x, point.y, unplugged.current) : null;
        pressed = id !== null && point ? { id, ...point } : null;
      }
      if (pressed) event.stopPropagation();
    };
    const up = (event: Event) => {
      if (!pressed) return;
      event.stopPropagation();
      // Whether the finger stayed put is read here, where it was lifted. The
      // click that follows a tap carries the place of whatever the browser
      // took the tap for: WebKit reports the cable's own line, some 13px from
      // a finger beside it, and the tap was then thrown away as a drag.
      const point = pointOf(event);
      if (point && pressed.lifted === undefined) {
        pressed.lifted = Math.hypot(point.x - pressed.x, point.y - pressed.y) <= TAP_SLOP_PX;
      }
    };
    // Told on the click, the last event of a press: telling it earlier moves
    // the page (the cable's card is scrolled into view), and the events still
    // to come would land on whatever is under the finger by then.
    const click = (event: Event) => {
      if (!pressed) return;
      event.stopPropagation();
      const point = pointOf(event);
      const { id, x, y, lifted } = pressed;
      pressed = null;
      const stayed =
        lifted ?? (point !== null && Math.hypot(point.x - x, point.y - y) <= TAP_SLOP_PX);
      if (stayed) report.current?.({ kind: 'link', id });
    };
    const cancel = () => {
      pressed = null;
    };
    const downs = ['pointerdown', 'mousedown', 'touchstart'];
    const ups = ['pointerup', 'mouseup', 'touchend'];
    for (const type of downs) {
      element.addEventListener(type, down, { capture: true, passive: true });
    }
    for (const type of ups) element.addEventListener(type, up, { capture: true, passive: true });
    element.addEventListener('click', click, true);
    element.addEventListener('pointercancel', cancel, true);
    return () => {
      for (const type of downs) element.removeEventListener(type, down, true);
      for (const type of ups) element.removeEventListener(type, up, true);
      element.removeEventListener('click', click, true);
      element.removeEventListener('pointercancel', cancel, true);
    };
  }, [root]);
}

/**
 * The exercise's network as it stands now. It cannot be edited here: the form
 * is the only way to change a setting, so nothing outside the allow-list moves.
 */
export function ExerciseDiagram({
  topology,
  replay,
  highlightNodeId,
  highlightEdgeId = null,
  label,
  locale,
  legend = false,
  onPick,
}: {
  topology: TopologySnapshot;
  replay: DiagramReplay | null;
  /** The device of the setting the learner is working on. */
  highlightNodeId: string | null;
  /** The cable on the side of a router the learner pointed at. */
  highlightEdgeId?: string | null;
  label: string;
  locale: 'en' | 'ja';
  /** A phone: the page shows `DiagramLegend` under the picture, so the notes are not said twice. */
  legend?: boolean;
  /** A device or a cable was pressed. No panel opens; the page decides what a press means. */
  onPick?: (pick: DiagramPick) => void;
}) {
  // `NetlabProvider` computes the route tables itself; it only needs the Map to exist.
  const wide = useMemo<NetworkTopology>(
    () => ({ ...topology, routeTables: new Map() }),
    [topology],
  );
  // On a phone the devices stand a few to a row, so the fit draws them readably,
  // each where no link has to pass through it (REQ-665). Worked out once per
  // network: changing a setting moves nothing.
  const shape = JSON.stringify([
    topology.nodes.map((node) => [node.id, node.position.x, node.position.y]),
    topology.edges.map((edge) => [edge.id, edge.source, edge.target]),
  ]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const places = useMemo(() => exercisePhonePlaces(topology), [shape]);
  const phone = usePhoneTopology(wide, places);
  const runnable = phone.topology;
  const notes = useMemo(() => diagramNotesLines(topology, locale), [topology, locale]);
  const warning = useMemo(() => noAddressNote(topology, locale), [topology, locale]);
  // Read when the replay is asked for: the settings of that moment are the ones it was graded on.
  const shownReplay = useMemo(
    () => (replay ? { ...replay, trace: shownTrace(replay.trace, topology) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replay],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const downIds = useMemo(
    () =>
      new Set(topology.edges.filter((edge) => edge.data?.state === 'down').map((edge) => edge.id)),
    [topology],
  );
  useCablePresses(rootRef, onPick, downIds);
  const css = [
    // The library's 14px dot is hard to follow on a phone.
    `${SCOPE} [data-testid="canvas-packet"]{width:20px !important;height:20px !important;margin:-3px 0 0 -3px;}`,
    // The library draws a device's name on one 60px line, and a name such as
    // 「教室のパソコン」 ran out of its box. Here a name gets 70px and a second
    // line; the box gives up the same height in padding, so no device grows and
    // the cables stay where the layout put them (`templates/shared/labelFit.ts`).
    `${SCOPE} ${NODE}{padding-top:5px !important;padding-bottom:5px !important;}`,
    `${SCOPE} ${NODE} > div[style*="font-weight: bold"]{white-space:normal;overflow-wrap:anywhere;line-height:1.25;min-height:2.5em;margin:0 -5px;display:flex;align-items:center;justify-content:center;}`,
    highlightNodeId === null
      ? ''
      : `${SCOPE} [data-id=${JSON.stringify(highlightNodeId)}] ${NODE}{outline:3px solid var(--netlab-accent-cyan);outline-offset:0;border-radius:8px;}`,
    highlightEdgeId === null
      ? ''
      : `${SCOPE} g.netlab-edge[data-edge-id=${JSON.stringify(highlightEdgeId)}] path{stroke:var(--netlab-accent-cyan) !important;stroke-width:5px !important;}`,
    // What the texts point at: each router side's address, each access port's VLAN.
    diagramNotesCss(topology, SCOPE),
  ].join('\n');
  return (
    <div
      ref={rootRef}
      data-testid="exercise-diagram"
      data-exercise-diagram=""
      role="group"
      aria-label={label}
      style={{ position: 'absolute', inset: 0 }}
    >
      <style>{css}</style>
      {/* The notes are generated content, which a screen reader and a test cannot
          read, and on a phone the boxes are drawn too small to read them on:
          there they are a legend over the picture; elsewhere they are said, unseen. */}
      {/* Said, unseen: beside the picture the notes are on the boxes; on a phone
          they are the legend under the picture (`DiagramLegend`). */}
      {notes.length > 0 && !legend ? (
        <ul
          data-testid="exercise-diagram-notes"
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            margin: -1,
            padding: 0,
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            whiteSpace: 'nowrap',
          }}
        >
          {notes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {/* Beside the picture: what the ⚠ on a device means. On a phone the legend says it. */}
      {warning !== null && !legend ? (
        <p
          data-testid="exercise-diagram-warning-note"
          style={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            zIndex: 5,
            margin: 0,
            maxWidth: 'calc(100% - 16px)',
            padding: '4px 8px',
            borderRadius: 6,
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--netlab-text-primary)',
            background: 'var(--netlab-bg-panel)',
            border: '1px solid var(--netlab-border)',
            pointerEvents: 'none',
          }}
        >
          {warning}
        </p>
      ) : null}
      <NetlabProvider key={phone.layout} topology={runnable}>
        {/* Inside the library's provider, which sets its own catalogue: the words
            for a cable that is out and for a replay that stops are the page's
            (`replayShown.ts`). */}
        <I18nProvider locale={locale} catalog={diagramWords(locale)}>
          {/* The main-thread engine: only a replay runs here, and a worker per keystroke would be waste. */}
          <SimulationProvider useMainThread>
            <ReplayDriver replay={shownReplay} />
            {/* A picture, not an editor: devices stay where the exercise put them, and
              a wheel or a finger over the diagram scrolls the page instead of zooming. */}
            {/* On a phone the zoom buttons took the room the fit needs, and a
                picture that fits itself has nothing to zoom (TC-1600). */}
            <NetlabCanvas
              followTopology
              minimap={false}
              controls={phone.layout !== 'narrow'}
              fitViewPadding={0.2}
              interactiveGraph={false}
            >
              <SelectionGuard onPick={onPick} />
            </NetlabCanvas>
          </SimulationProvider>
        </I18nProvider>
      </NetlabProvider>
    </div>
  );
}

/**
 * The picture in words, for a phone: every device with its address, in text a
 * person can read (the names and addresses on the picture are 3 to 5 pixels
 * high there). It stands under the picture, in the flow of the page, so it
 * covers no device.
 */
export function DiagramLegend({
  topology,
  locale,
}: {
  topology: TopologySnapshot;
  locale: 'en' | 'ja';
}) {
  const lines = useMemo(() => {
    const warning = noAddressNote(topology, locale);
    return [...diagramLegendLines(topology, locale), ...(warning === null ? [] : [warning])];
  }, [topology, locale]);
  if (lines.length === 0) return null;
  return (
    <ul
      data-testid="exercise-diagram-notes"
      data-legend=""
      aria-label={
        locale === 'ja' ? '図の機器とアドレス' : 'The devices on the diagram and their addresses'
      }
      style={{
        margin: 0,
        padding: '6px 16px 8px',
        listStyle: 'none',
        fontFamily: 'ui-monospace, monospace',
        fontSize: 12,
        lineHeight: 1.6,
        color: 'var(--netlab-text-primary)',
        background: 'var(--netlab-bg-primary)',
        borderTop: '1px solid var(--netlab-border)',
        overflowWrap: 'anywhere',
      }}
    >
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
