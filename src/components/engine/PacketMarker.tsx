import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Graph } from '@maxgraph/core';
import type { NetlabEdge } from '../../types/topology';
import { SimulationContext } from '../../simulation/SimulationContextValue';
import type { CanvasPacket } from './canvasEngine';
import { factTag, factTrail } from './packetFacts';
import type { HopBubble, HopBubbleKind, PacketStop } from './packetStory';

/**
 * The packet itself, drawn on the diagram: a dot that travels along the links
 * to the device the shown hop is at and rests there, and a sentence at the
 * device where something happened.
 *
 * Positions come from maxGraph's own view of the cells, so the dot follows the
 * links as they are routed, and is recomputed whenever the view pans, zooms or
 * redraws (`revision`).
 */

interface Point {
  x: number;
  y: number;
}

const MARKER_SIZE = 14;
/** Time the dot takes over one link when stepping. Shorter than autoplay's 500ms tick. */
const HOP_MS = 420;
/** Time per link when replaying a whole journey, and the most a journey may take. */
const JOURNEY_LINK_MS = 380;
const JOURNEY_MAX_MS = 3200;
/** The least room a bubble keeps from the canvas's edges. */
const EDGE_GAP = 4;
/** How long the packet waits at a stop on its way, so the bubble there can be read. */
const STOP_MS = 900;
/**
 * The most a journey with stops may take: a page that waits for the packet to
 * come to rest gives up after 6 s. The links go faster to fit, down to
 * `STOPPING_LINK_MIN_MS` each.
 */
const STOPPING_JOURNEY_MAX_MS = 5600;
const STOPPING_LINK_MIN_MS = 180;
/** How long the packet waits where a device changes it: two MAC addresses are read there. */
const FACTS_MS = { first: 1300, again: 700 } as const;
/** The most a journey showing those waits may take, on top of its links. */
const FACTS_WAIT_MAX_MS = 8000;
/** How long a packet is still before it counts as at rest. */
const REST_MS = 120;
/** The tag over the packet: its height, and how far its foot stays clear of the dot. */
const TAG_HEIGHT = 16;
const TAG_GAP = 4;

const BUBBLE_ACCENT: Record<HopBubbleKind, string> = {
  arpRequest: 'var(--netlab-accent-yellow)',
  arpReply: 'var(--netlab-accent-yellow)',
  notForMe: 'var(--netlab-text-secondary)',
  nat: 'var(--netlab-accent-purple)',
  drop: 'var(--netlab-accent-red)',
  icmpError: 'var(--netlab-accent-orange)',
  rewrite: 'var(--netlab-accent-cyan)',
};

const TAG_STYLE: React.CSSProperties = {
  position: 'absolute',
  boxSizing: 'border-box',
  height: TAG_HEIGHT,
  padding: '0 5px',
  borderRadius: 4,
  background: 'var(--netlab-bg-elevated)',
  color: 'var(--netlab-text-primary)',
  fontFamily: 'monospace',
  fontSize: 11,
  fontWeight: 700,
  lineHeight: `${TAG_HEIGHT - 2}px`,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

function stateOf(graph: Graph, id: string) {
  const cell = graph.getDataModel().getCell(id);
  return cell ? graph.getView().getState(cell) : null;
}

/** Where the dot sits on a device: on the middle of its top edge, clear of its icon. */
function restPoint(graph: Graph, id: string): Point | null {
  const state = stateOf(graph, id);
  if (!state) return null;
  return { x: state.getCenterX(), y: state.y };
}

/** The drawn route of the link between two devices, oriented from `from` to `to`. */
function linkPoints(graph: Graph, edges: readonly NetlabEdge[], from: string, to: string): Point[] {
  const edge = edges.find(
    (candidate) =>
      (candidate.source === from && candidate.target === to) ||
      (candidate.source === to && candidate.target === from),
  );
  const points = (edge ? stateOf(graph, edge.id)?.absolutePoints : null) ?? [];
  const drawn = points.filter((point): point is NonNullable<typeof point> => point != null);
  const oriented = edge?.source === to ? [...drawn].reverse() : drawn;
  return oriented.map((point) => ({ x: point.x, y: point.y }));
}

/**
 * The links with the ones the packet crossed first, so that where two devices
 * are joined by more than one link the dot takes the one it crossed (REQ-801).
 */
export function edgesTakenFirst(
  edges: readonly NetlabEdge[],
  taken: readonly string[],
): readonly NetlabEdge[] {
  if (taken.length === 0) return edges;
  const order = new Map(taken.map((id, index) => [id, index]));
  const rank = (edge: NetlabEdge) => order.get(edge.id) ?? taken.length;
  return [...edges].sort((a, b) => rank(a) - rank(b));
}

/** Every point the dot passes through, from the first device of the route to the last. */
export function travelPath(
  graph: Graph,
  edges: readonly NetlabEdge[],
  route: readonly string[],
): Point[] {
  return travelPoints(graph, edges, route).path;
}

/** The points the dot passes through, and where on them it is at each device of the route (-1: not drawn). */
function travelPoints(
  graph: Graph,
  edges: readonly NetlabEdge[],
  route: readonly string[],
): { path: Point[]; at: number[] } {
  const path: Point[] = [];
  const at: number[] = [];
  route.forEach((id, index) => {
    const rest = restPoint(graph, id);
    if (!rest) {
      at.push(-1);
      return;
    }
    const previous = route[index - 1];
    if (previous !== undefined) path.push(...linkPoints(graph, edges, previous, id));
    path.push(rest);
    at.push(path.length - 1);
  });
  return { path, at };
}

/** The last device of the route the packet has got to, `elapsed` into its run; arrivals in the same unit. */
function reachedIndex(arrivals: readonly number[], elapsed: number): number {
  let reached = 0;
  arrivals.forEach((arrives, index) => {
    if (arrives >= 0 && elapsed >= arrives) reached = index;
  });
  return reached;
}

function translate(point: Point): string {
  return `translate(${point.x - MARKER_SIZE / 2}px, ${point.y - MARKER_SIZE / 2}px)`;
}

/** A position at a moment of a journey, in milliseconds from its start. */
interface TimedPoint {
  point: Point;
  at: number;
}

/** The points from one device to the next, timed evenly by distance over `ms`. */
function timedLink(path: readonly Point[], start: number, ms: number): TimedPoint[] {
  const lengths = path.map((point, index) =>
    index === 0 ? 0 : Math.hypot(point.x - path[index - 1]!.x, point.y - path[index - 1]!.y),
  );
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let travelled = 0;
  return path.slice(1).map((point, index) => {
    travelled += lengths[index + 1]!;
    const share = total > 0 ? travelled / total : (index + 1) / (path.length - 1);
    return { point, at: start + share * ms };
  });
}

/** A journey that waits on its way: where the packet and its copies are, and when each wait is. */
interface StoppingJourney {
  duration: number;
  packet: TimedPoint[];
  /** When each stop's wait begins and ends. */
  waits: { start: number; end: number }[];
  /** Each copy's own frames, by stop then copy, null for one that cannot be drawn. */
  copies: (Keyframe[] | null)[][];
  /** When the packet gets to each device of the route, and when it goes on. */
  arrive: number[];
  leave: number[];
}

/** How long the packet waits at each stop. */
function waitTimes(stops: readonly PacketStop[]): number[] {
  const times = stops.map((stop) => (stop.facts ? FACTS_MS[stop.facts] : STOP_MS));
  const total = times.reduce((sum, time) => sum + time, 0);
  return total > FACTS_WAIT_MAX_MS && stops.some((stop) => stop.facts)
    ? times.map((time) => (time * FACTS_WAIT_MAX_MS) / total)
    : times;
}

/**
 * The timing of a journey with stops: every link takes the same time, as the
 * plain journey's do, and the packet waits `STOP_MS` at each stop. A copy of
 * a flooded frame leaves its device when the packet last left it and arrives
 * with the packet at the stop, waits there with it, then is gone.
 */
export function stoppingJourney(
  graph: Graph,
  edges: readonly NetlabEdge[],
  route: readonly string[],
  stops: readonly PacketStop[],
): StoppingJourney | null {
  const rests = route.map((id) => restPoint(graph, id));
  if (rests.some((rest) => rest === null)) return null;
  const links = route.length - 1;
  const waitMs = waitTimes(stops);
  // Asked to show what changes, the page waits for it: the links keep their pace.
  const budget = stops.some((stop) => stop.facts)
    ? JOURNEY_MAX_MS
    : STOPPING_JOURNEY_MAX_MS - stops.length * STOP_MS;
  const moving = Math.min(
    links * JOURNEY_LINK_MS,
    JOURNEY_MAX_MS,
    Math.max(links * STOPPING_LINK_MIN_MS, budget),
  );
  const linkMs = links > 0 ? moving / links : 0;
  const stopAt = new Map(stops.map((stop, index) => [stop.routeIndex, index]));
  const packet: TimedPoint[] = [{ point: rests[0]!, at: 0 }];
  const arrive: number[] = [];
  const leave: number[] = [];
  const waits: StoppingJourney['waits'] = stops.map(() => ({ start: 0, end: 0 }));
  let now = 0;
  route.forEach((id, index) => {
    if (index > 0) {
      const path = [
        rests[index - 1]!,
        ...linkPoints(graph, edges, route[index - 1]!, id),
        rests[index]!,
      ];
      packet.push(...timedLink(path, now, linkMs));
      now += linkMs;
    }
    arrive[index] = now;
    const stop = stopAt.get(index);
    if (stop !== undefined) {
      waits[stop] = { start: now, end: now + waitMs[stop]! };
      now += waitMs[stop]!;
      packet.push({ point: rests[index]!, at: now });
    }
    leave[index] = now;
  });
  const duration = now;
  if (!(duration > 0)) return null;
  const offset = (at: number) => Math.min(1, Math.max(0, at / duration));
  const copies = stops.map((stop) =>
    stop.copies.map((copy) => {
      let from = -1;
      for (let index = stop.routeIndex - 1; index >= 0; index -= 1) {
        if (route[index] === copy.from) {
          from = index;
          break;
        }
      }
      const start = restPoint(graph, copy.from);
      const end = restPoint(graph, copy.to);
      if (from < 0 || !start || !end) return null;
      const departs = leave[from]!;
      const arrives = arrive[stop.routeIndex]!;
      const path = [start, ...linkPoints(graph, edges, copy.from, copy.to), end];
      const hidden = { opacity: 0, transform: translate(start) };
      return [
        { ...hidden, offset: 0 },
        { ...hidden, offset: offset(departs) },
        { opacity: 1, transform: translate(start), offset: offset(departs) },
        ...timedLink(path, departs, arrives - departs).map(({ point, at }) => ({
          opacity: 1,
          transform: translate(point),
          offset: offset(at),
        })),
        { opacity: 1, transform: translate(end), offset: offset(leave[stop.routeIndex]!) },
        { opacity: 0, transform: translate(end), offset: offset(leave[stop.routeIndex]!) },
        { opacity: 0, transform: translate(end), offset: 1 },
      ];
    }),
  );
  return {
    duration,
    packet,
    waits,
    copies,
    arrive,
    leave,
  };
}

/** A sentence on the diagram, above the device it is about. */
function Bubble({
  graph,
  bubble,
  text,
  testId,
  lift = 0,
}: {
  graph: Graph;
  bubble: HopBubble;
  text: string;
  testId: string;
  /** Room kept under the bubble for the tag over the packet. */
  lift?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Moved sideways as far as it takes to stay inside the canvas: over a
  // device at the edge, half of it was cut off ("RP question: …").
  const [shift, setShift] = useState(0);
  // Measured after every render, as the device moves with a pan or a zoom; it
  // settles, since a shift that already fits is not set again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const element = ref.current;
    const area = (element?.offsetParent as HTMLElement | null)?.getBoundingClientRect();
    if (!element || !area) return;
    const box = element.getBoundingClientRect();
    const left = box.left - shift;
    const right = box.right - shift;
    const next =
      Math.max(0, area.left + EDGE_GAP - left) - Math.max(0, right - (area.right - EDGE_GAP));
    if (Math.abs(next - shift) > 0.5) setShift(next);
  });
  const at = stateOf(graph, bubble.nodeId);
  if (!at) return null;
  return (
    <div
      ref={ref}
      data-testid={testId}
      data-kind={bubble.kind}
      data-at={bubble.nodeId}
      style={{
        position: 'absolute',
        left: at.getCenterX(),
        top: at.y - MARKER_SIZE - lift,
        transform: `translate(calc(-50% + ${shift}px), -100%)`,
        width: 'max-content',
        maxWidth: bubble.kind === 'rewrite' ? 290 : 260,
        // The new frame's two addresses are a line each.
        whiteSpace: 'pre-line',
        padding: '5px 10px',
        borderRadius: 8,
        border: `2px solid ${BUBBLE_ACCENT[bubble.kind]}`,
        background: 'var(--netlab-bg-elevated)',
        color: 'var(--netlab-text-primary)',
        fontSize: 12,
        lineHeight: 1.4,
        fontWeight: 600,
        textAlign: 'center',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      {text}
    </div>
  );
}

export function PacketMarker({
  graph,
  edges: drawnEdges,
  packet,
  revision,
  label,
  bubbleText,
  wordsFor,
  onRest,
}: {
  graph: Graph;
  edges: readonly NetlabEdge[];
  packet: CanvasPacket;
  /** Changes whenever the view moves or the cells are redrawn. */
  revision: number;
  /** The packet's name on the diagram, while it travels and once it rests. */
  label: { moving: string; resting: string };
  bubbleText: string | null;
  /** The words for a bubble said at a stop on the way. */
  wordsFor: (bubble: HopBubble) => string | null;
  /** Told which showing has come to rest, or null while one travels. */
  onRest: (packetId: string | null) => void;
}) {
  const markerRef = useRef<HTMLDivElement>(null);
  const copiesRef = useRef<HTMLDivElement>(null);
  // The links the shown trace crossed, the shown hop's first (REQ-801).
  const simulation = useContext(SimulationContext)?.state;
  const trace = simulation?.traces.find((item) => item.packetId === simulation.currentTraceId);
  const shownHop = simulation && trace ? trace.hops[simulation.currentStep] : undefined;
  const taken = [shownHop, ...(trace?.hops ?? [])].flatMap((hop) =>
    hop?.activeEdgeId ? [hop.activeEdgeId] : [],
  );
  const takenKey = taken.join(' ');
  const edges = useMemo(
    () => edgesTakenFirst(drawnEdges, takenKey ? takenKey.split(' ') : []),
    [drawnEdges, takenKey],
  );
  const [moving, setMoving] = useState(false);
  /** The stop the packet is waiting at, while it waits. */
  const [waitingAt, setWaitingAt] = useState<number | null>(null);
  /** Where on the route the packet is, or is on its way into, while it travels. */
  const [place, setPlace] = useState<{ index: number; when: 'arriving' | 'at' }>({
    index: 0,
    when: 'at',
  });
  /** The last device of the route a travelling journey has got to (REQ-749). */
  const [reached, setReached] = useState(0);
  void revision;

  // A showing starts still, then moves: what is said at its rest waits a moment.
  useEffect(() => {
    onRest(null);
    if (moving) return undefined;
    const timer = setTimeout(() => onRest(packet.id), REST_MS);
    return () => clearTimeout(timer);
  }, [moving, packet.id, onRest]);

  const rest = restPoint(graph, packet.route[packet.route.length - 1] ?? packet.at);
  const hasRest = rest !== null;
  const stops = packet.stops ?? [];

  // Play the motion once per showing, not on every pan or redraw.
  useLayoutEffect(() => {
    const element = markerRef.current;
    if (!element || !hasRest) return undefined;
    if (stops.length > 0 || packet.facts) return playStops(element);
    const { path, at: pointAt } = travelPoints(graph, edges, packet.route);
    if (!packet.animate || path.length < 2 || typeof element.animate !== 'function') {
      setMoving(false);
      return undefined;
    }
    const lengths = path.map((point, index) =>
      index === 0 ? 0 : Math.hypot(point.x - path[index - 1]!.x, point.y - path[index - 1]!.y),
    );
    const total = lengths.reduce((sum, length) => sum + length, 0);
    if (!(total > 0)) {
      setMoving(false);
      return undefined;
    }
    let travelled = 0;
    const keyframes = path.map((point, index) => {
      travelled += lengths[index]!;
      return { transform: translate(point), offset: travelled / total };
    });
    const links = packet.route.length - 1;
    const journey = links > 1;
    const animation = element.animate(keyframes, {
      duration: journey ? Math.min(JOURNEY_MAX_MS, links * JOURNEY_LINK_MS) : HOP_MS,
      easing: journey ? 'linear' : 'ease-in-out',
    });
    setMoving(true);
    setReached(0);
    // A journey says how far it has got as it reaches each device (REQ-749).
    const lengthAt: number[] = [];
    lengths.reduce((sum, length, index) => (lengthAt[index] = sum + length), 0);
    const arrivals = pointAt.map((index) => (index < 0 ? -1 : lengthAt[index]! / total));
    let frame = 0;
    const follow = () => {
      const duration = Number(animation.effect?.getTiming().duration ?? 0);
      const elapsed = duration > 0 ? Number(animation.currentTime ?? 0) / duration : 0;
      const index = reachedIndex(arrivals, elapsed);
      setReached((known) => (known === index ? known : index));
      frame = requestAnimationFrame(follow);
    };
    if (journey && packet.reached) follow();
    animation.onfinish = () => {
      cancelAnimationFrame(frame);
      setMoving(false);
    };
    return () => {
      animation.onfinish = null;
      cancelAnimationFrame(frame);
      animation.cancel();
    };

    /**
     * A journey that waits on its way (REQ-454): the packet and its copies run
     * as one timeline, and the bubbles of the stop it waits at are shown. The
     * copies and the bubbles follow the packet's own clock, so a page that
     * slows the packet's animation slows them with it.
     */
    function playStops(marker: HTMLDivElement): (() => void) | undefined {
      const journey = stoppingJourney(graph, edges, packet.route, stops);
      if (!packet.animate || !journey || typeof marker.animate !== 'function') {
        setMoving(false);
        return undefined;
      }
      const main = marker.animate(
        journey.packet.map(({ point, at }) => ({
          transform: translate(point),
          offset: at / journey.duration,
        })),
        { duration: journey.duration, easing: 'linear' },
      );
      const copyElements = Array.from(
        copiesRef.current?.querySelectorAll<HTMLElement>('[data-testid="canvas-packet-copy"]') ??
          [],
      );
      const copies = journey.copies.flat().flatMap((frames, index) => {
        const copy = copyElements[index];
        if (!frames || !copy || typeof copy.animate !== 'function') return [];
        const animation = copy.animate(frames, { duration: journey.duration, easing: 'linear' });
        animation.pause();
        return [animation];
      });
      let frame = 0;
      let shown: number | null = null;
      setReached(0);
      const follow = () => {
        const time = Number(main.currentTime ?? 0);
        for (const copy of copies) copy.currentTime = time;
        const got = reachedIndex(journey.arrive, time);
        setReached((known) => (known === got ? known : got));
        const index = journey.waits.findIndex((wait) => time >= wait.start && time < wait.end);
        const next = index < 0 ? null : index;
        if (next !== shown) {
          shown = next;
          setWaitingAt(next);
        }
        if (packet.facts) {
          const index = journey.leave.findIndex((leaves) => time < leaves);
          const at = index < 0 ? journey.leave.length - 1 : index;
          const when = time >= journey.arrive[at]! ? 'at' : 'arriving';
          setPlace((known) =>
            known.index === at && known.when === when ? known : { index: at, when },
          );
        }
        frame = requestAnimationFrame(follow);
      };
      setMoving(true);
      follow();
      main.onfinish = () => {
        cancelAnimationFrame(frame);
        for (const copy of copies) copy.cancel();
        setWaitingAt(null);
        setMoving(false);
      };
      return () => {
        main.onfinish = null;
        cancelAnimationFrame(frame);
        main.cancel();
        for (const copy of copies) copy.cancel();
        setWaitingAt(null);
      };
    }
    // Keyed on the showing; the edges and graph are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packet.id, packet.animate, hasRest]);

  if (!rest) return null;
  const tag = packet.facts
    ? moving
      ? factTag(packet.facts, place.index, place.when)
      : factTag(packet.facts, packet.route.length - 1, 'at')
    : null;
  const lift = tag ? TAG_HEIGHT + TAG_GAP : 0;
  return (
    <>
      <div
        ref={markerRef}
        data-testid="canvas-packet"
        data-at={packet.at}
        data-moving={moving ? 'true' : 'false'}
        {...(moving && packet.reached
          ? { 'data-reached-step': packet.reached[Math.min(reached, packet.reached.length - 1)] }
          : {})}
        role="img"
        aria-label={moving ? label.moving : label.resting}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: MARKER_SIZE,
          height: MARKER_SIZE,
          borderRadius: '50%',
          background: packet.color,
          border: '2px solid var(--netlab-bg-primary)',
          boxShadow: `0 0 0 2px ${packet.color}, 0 0 10px 2px ${packet.color}`,
          boxSizing: 'border-box',
          transform: translate(rest),
          pointerEvents: 'none',
          zIndex: 1,
        }}
      >
        {tag ? (
          // Part of the dot, so it travels with it.
          <div
            data-testid="canvas-packet-facts"
            aria-hidden="true"
            style={{
              ...TAG_STYLE,
              left: '50%',
              bottom: `calc(100% + ${TAG_GAP}px)`,
              transform: 'translateX(-50%)',
              border: `1px solid ${packet.color}`,
            }}
          >
            {tag}
          </div>
        ) : null}
      </div>
      {/* What each router took off, kept once the packet rests (REQ-708). */}
      {moving
        ? null
        : factTrail(packet).map(({ nodeId, text }) => {
            const at = stateOf(graph, nodeId);
            return at ? (
              <div
                key={nodeId}
                data-testid="canvas-packet-trail"
                data-at={nodeId}
                aria-hidden="true"
                style={{
                  ...TAG_STYLE,
                  left: at.getCenterX(),
                  top: at.y - TAG_GAP,
                  transform: 'translate(-50%, -100%)',
                  border: '1px dashed var(--netlab-text-secondary)',
                }}
              >
                {text}
              </div>
            ) : null;
          })}
      {/* The copies of a flooded question, hidden until they travel. */}
      {stops.some((stop) => stop.copies.length > 0) ? (
        <div ref={copiesRef} aria-hidden="true">
          {stops.flatMap((stop, stopIndex) =>
            stop.copies.map((copy, copyIndex) => (
              <div
                key={`${stopIndex}:${copyIndex}`}
                data-testid="canvas-packet-copy"
                data-to={copy.to}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: MARKER_SIZE,
                  height: MARKER_SIZE,
                  borderRadius: '50%',
                  background: packet.color,
                  border: '2px solid var(--netlab-bg-primary)',
                  boxSizing: 'border-box',
                  opacity: 0,
                  pointerEvents: 'none',
                  zIndex: 1,
                }}
              />
            )),
          )}
        </div>
      ) : null}
      {waitingAt !== null
        ? (stops[waitingAt]?.bubbles ?? []).map((bubble, index) => {
            const text = wordsFor(bubble);
            return text ? (
              <Bubble
                key={`${waitingAt}:${index}`}
                graph={graph}
                bubble={bubble}
                text={text}
                testId="canvas-stop-bubble"
                lift={lift}
              />
            ) : null;
          })
        : null}
      {packet.bubble && bubbleText && !moving ? (
        <Bubble
          graph={graph}
          bubble={packet.bubble}
          text={bubbleText}
          testId="canvas-hop-bubble"
          lift={lift}
        />
      ) : null}
    </>
  );
}
