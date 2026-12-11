import {
  isNeighborLookupHop,
  packetEnd,
  packetLeg,
  type PacketTrace,
} from '../../src/types/simulation';
import type { CourseStep } from './courseSteps';

/**
 * The choice of a step's prediction that its run bore out (REQ-586), or null
 * for a step that asks none. Read from the trace, so the verdict can never
 * disagree with what the diagram just showed.
 */
export function predictionAnswer(step: CourseStep, trace: PacketTrace): string | null {
  const judge = step.predict?.judge;
  if (!judge) return null;
  if (judge.kind === 'ends-at') return packetEnd(trace)?.nodeId ?? null;
  // The packet itself: a copy of the ARP question that reached the device and
  // was thrown away is not the packet reaching it.
  const own = packetLeg(trace).filter((hop) => !isNeighborLookupHop(hop));
  const reached = own.some(
    (hop) =>
      hop.nodeId === judge.nodeId ||
      (hop.flood?.copies ?? []).some((copy) => copy.toNodeId === judge.nodeId),
  );
  return reached ? 'yes' : 'no';
}

/** One row of a switch's MAC table, and the frame that taught it. */
export interface LearnedRow {
  readonly mac: string;
  /** The switch port, counted from 1 as the course says it. */
  readonly port: number;
  /** The device at the other end of that port. */
  readonly host: string;
  /** Which frame taught it: the ARP question, its answer, or the packet itself. */
  readonly teacher: 'question' | 'answer' | 'packet';
  /** The index of the send that taught it. */
  readonly run: number;
}

/** The port, counted from 1, by which each device is cabled to `switchId`. */
function portsOf(step: CourseStep, switchId: string): Map<string, number> {
  const ports = new Map<string, number>();
  for (const edge of step.topology.edges) {
    const [host, handle] =
      edge.source === switchId
        ? [edge.target, edge.sourceHandle]
        : edge.target === switchId
          ? [edge.source, edge.targetHandle]
          : [null, null];
    const index = /^p(\d+)$/.exec(handle ?? '')?.[1];
    if (host && index !== undefined) ports.set(host, Number(index) + 1);
  }
  return ports;
}

/**
 * What the step's switch has learned after `traces`, in the order it learned
 * it (REQ-587): each frame that came into the switch from a device teaches the
 * sender's MAC address against the port it came in on. Each address is kept
 * from the first frame that taught it, as the switch keeps it.
 */
export function switchLearning(step: CourseStep, traces: readonly PacketTrace[]): LearnedRow[] {
  const switchId = step.macTable?.switchId;
  if (!switchId) return [];
  const ports = portsOf(step, switchId);
  const rows: LearnedRow[] = [];
  const learn = (
    mac: string | undefined,
    host: string | undefined,
    teacher: LearnedRow['teacher'],
    run: number,
  ) => {
    const port = host ? ports.get(host) : undefined;
    if (!mac || !host || port === undefined) return;
    if (rows.some((row) => row.mac === mac)) return;
    rows.push({ mac, port, host, teacher, run });
  };
  traces.forEach((trace, run) => {
    for (const hop of trace.hops) {
      // A question or an answer sent from a device cabled to the switch
      // crosses the switch on its way.
      if (hop.event === 'arp-request' || hop.event === 'arp-reply') {
        const mac = hop.arpFrame?.srcMac ?? hop.srcMac;
        learn(mac, hop.nodeId, hop.event === 'arp-request' ? 'question' : 'answer', run);
      } else if (!isNeighborLookupHop(hop) && hop.nodeId === switchId) {
        learn(hop.srcMac, hop.fromNodeId, 'packet', run);
      }
    }
  });
  return rows;
}
