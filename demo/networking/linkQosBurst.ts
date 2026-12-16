/**
 * The per-link QoS lesson's burst (REQ-660): packets that reach R2 at the same
 * moment, put through the simulator's own link queue (`LinkQueue`), one tick a
 * millisecond. The first goes straight onto the wire; the next wait, as many as
 * the queue holds; the rest are dropped at the tail.
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import { LinkQueue, stepsToPropagate, stepsToTransmit } from '../../src/simulation/LinkQueue';

export const BURST_PACKETS = 8;
export const PACKET_BYTES = 1500;

export interface BurstLink {
  readonly bandwidthBps: number;
  readonly propagationDelayMs: number;
  /** How many packets may wait behind the one being sent. */
  readonly queuePackets: number;
}

export interface BurstPacket {
  readonly number: number;
  readonly dropped: boolean;
  /** ms after the burst reached R2; null for a dropped packet. */
  readonly sendFrom: number | null;
  readonly sendTo: number | null;
  readonly arrives: number | null;
}

export interface BurstRun {
  readonly packets: readonly BurstPacket[];
  readonly arrived: number;
  readonly dropped: number;
  readonly lastArrivalMs: number;
}

export function runBurst(link: BurstLink): BurstRun {
  // Random loss is the single packet's subject: here a packet is lost to a full queue only.
  const queue = new LinkQueue({
    bandwidthBps: link.bandwidthBps,
    propagationDelayMs: link.propagationDelayMs,
    queueDepthSegments: link.queuePackets,
  });
  const sentAt = new Map<string, { from: number; to: number }>();
  const droppedIds = new Set<string>();
  const tick = (at: number) => {
    for (const out of queue.tickStep(at).dequeued) {
      sentAt.set(out.queued.segment.id, { from: out.txStartAtStep, to: out.txEndAtStep });
    }
  };
  const ids = Array.from({ length: BURST_PACKETS }, (_, index) => String(index + 1));
  for (const id of ids) {
    if (queue.enqueue({ id, byteLength: PACKET_BYTES }, 0).status === 'dropped') droppedIds.add(id);
    // The first packet leaves the queue for the wire before the second asks for a place.
    if (id === '1') tick(0);
  }
  const sending = stepsToTransmit(PACKET_BYTES, link.bandwidthBps);
  for (let at = 1; at <= sending * BURST_PACKETS; at += 1) {
    // Twice: one packet's last bit and the next one's first share a millisecond.
    tick(at);
    tick(at);
  }
  const propagation = stepsToPropagate(link.propagationDelayMs);
  const packets = ids.map((id) => {
    const times = sentAt.get(id);
    return {
      number: Number(id),
      dropped: droppedIds.has(id),
      sendFrom: times?.from ?? null,
      sendTo: times?.to ?? null,
      arrives: times ? times.to + propagation : null,
    };
  });
  const arrivals = packets.flatMap((packet) => (packet.arrives === null ? [] : [packet.arrives]));
  return {
    packets,
    arrived: arrivals.length,
    dropped: droppedIds.size,
    lastArrivalMs: Math.max(0, ...arrivals),
  };
}

export const BURST_QUEUES = [1, 4, 10] as const;
export const ASKED_QUEUE = 4;

/** Why the burst of the question ends as it does. */
export function burstWhy(link: BurstLink): Bilingual {
  const run = runBurst(link);
  const sending = stepsToTransmit(PACKET_BYTES, link.bandwidthBps);
  return {
    en: `${run.arrived} of ${BURST_PACKETS} arrive: one goes onto the wire, ${link.queuePackets} wait, and ${run.dropped} find the queue full and are dropped (drop-tail). Each waits ${sending} ms for every packet ahead of it, so the last arrives ${run.lastArrivalMs} ms after the burst: ${run.arrived} × ${sending} ms of sending + ${link.propagationDelayMs} ms of propagation.`,
    ja: `${BURST_PACKETS} 個のうち ${run.arrived} 個が届きます。1 個は回線に送り出され、${link.queuePackets} 個がキューで待ち、残りの ${run.dropped} 個は、キューがいっぱいなので捨てられます（ドロップテール）。前にいる 1 個につき ${sending} ms 待つので、最後の到着はバーストから ${run.lastArrivalMs} ms 後です（送り出し ${run.arrived} × ${sending} ms ＋ 伝搬 ${link.propagationDelayMs} ms）。`,
  };
}

/** The goals after the first burst, checked on the burst last run. */
export function linkQosChallenges(ran: BurstLink | null): Challenge[] {
  const run = ran ? runBurst(ran) : null;
  const sending = ran ? stepsToTransmit(PACKET_BYTES, ran.bandwidthBps) : 0;
  const allIn = run !== null && run.dropped === 0;
  const last = run?.lastArrivalMs ?? 0;
  return [
    {
      id: 'no-drop',
      goal: {
        en: `Get all ${BURST_PACKETS} packets of a burst across.`,
        ja: `バーストの ${BURST_PACKETS} 個をすべて届けてください。`,
      },
      hint: {
        en: 'Packets were dropped because there was no place to wait. How many places does this burst need?',
        ja: '捨てられたのは、待つ場所がなかったからです。このバーストには待つ場所がいくつ要るでしょう。',
      },
      reached: allIn,
      why: {
        en: `With ${ran?.queuePackets ?? 0} places nothing is dropped, but the last packet now takes ${last} ms. A longer queue turns loss into delay; it makes nothing faster.`,
        ja: `待つ場所が ${ran?.queuePackets ?? 0} 個あれば何も捨てられませんが、最後のパケットは ${last} ms かかります。キューを長くすると、損失が遅延に変わるだけで、速くはなりません。`,
      },
    },
    {
      id: 'all-in-40',
      goal: {
        en: `Get all ${BURST_PACKETS} packets across within 40 ms, with the propagation delay left at 20 ms.`,
        ja: `伝搬遅延は 20 ms のまま、${BURST_PACKETS} 個すべてを 40 ms 以内に届けてください。`,
      },
      hint: {
        en: `20 ms are gone to distance, which leaves 20 ms to send ${BURST_PACKETS} packets. Which setting makes sending shorter?`,
        ja: `20 ms は距離で使うので、${BURST_PACKETS} 個を送り出す時間は 20 ms です。送り出しを短くする設定はどれでしょう。`,
      },
      reached: allIn && ran?.propagationDelayMs === 20 && last <= 40,
      why: {
        en: `At ${(ran?.bandwidthBps ?? 0).toLocaleString('en-US')} bps one packet takes ${sending} ms to send, so the last arrives after ${BURST_PACKETS} × ${sending} + 20 = ${last} ms. Bandwidth shortens the sending and the waiting; the 20 ms of distance stay however fast the link is.`,
        ja: `${(ran?.bandwidthBps ?? 0).toLocaleString('en-US')} bps では 1 個の送り出しが ${sending} ms なので、最後の到着は ${BURST_PACKETS} × ${sending} ＋ 20 ＝ ${last} ms です。帯域を上げると、送り出しと待ち時間は短くなりますが、距離の 20 ms はどれだけ速い回線でも残ります。`,
      },
    },
  ];
}
