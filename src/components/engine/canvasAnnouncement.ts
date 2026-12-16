import type { TranslatorFn } from '../../i18n/types';
import type { PacketTrace } from '../../types/simulation';
import { traceOutcome } from '../simulation/traceWords';
import type { CanvasPacket } from './canvasEngine';
import { factTag, factTrail } from './packetFacts';
import type { HopBubble } from './packetStory';

/**
 * What the canvas tells a screen reader once the packet has come to rest
 * (REQ-709): how a journey ended and what the diagram says about it, or what
 * happened at the hop being shown. Empty when the diagram says nothing.
 */
export function canvasAnnouncement(
  packet: CanvasPacket,
  trace: PacketTrace | undefined,
  words: {
    t: TranslatorFn;
    say: (bubble: HopBubble) => string | null;
    labelOf: (nodeId: string) => string;
    /** True when the step controls on the page already say how the trace ended. */
    outcomeSaid: boolean;
  },
): string {
  const { t, say, labelOf, outcomeSaid } = words;
  const at = (nodeId: string, text: string | null) =>
    text ? `${labelOf(nodeId)}: ${text.replace(/\n/g, ', ')}` : null;
  const bubble = packet.bubble ? at(packet.bubble.nodeId, say(packet.bubble)) : null;
  const tag = packet.facts ? factTag(packet.facts, packet.route.length - 1, 'at') : null;
  const resting = at(packet.route[packet.route.length - 1] ?? packet.at, tag);

  if (!packet.journey) return sentences([resting, bubble]);

  const drop = packet.stops
    .flatMap((stop) => stop.bubbles)
    .find((candidate) => candidate.kind === 'drop');
  const delivered = trace?.status === 'delivered' && !outcomeSaid ? traceOutcome(trace, t) : null;
  return sentences([
    delivered,
    ...factTrail(packet).map(({ nodeId, text }) => at(nodeId, text)),
    drop ? at(drop.nodeId, say(drop)) : null,
    bubble,
  ]);
}

/** The parts one after another, each ending as a sentence so it is read with a pause. */
function sentences(parts: (string | null)[]): string {
  return parts
    .filter((part): part is string => !!part)
    .map((part) => (/[.。!?！？]$/.test(part) ? part : `${part}.`))
    .join(' ');
}
