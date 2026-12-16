/**
 * The L4S lesson (REQ-377): one bottleneck shared round by round (one round is
 * the base RTT) by a sender that grows its window by a few packets a round.
 * The window is the packets in flight: what the line carries in one round
 * (CAPACITY) plus what waits in the buffer; anything beyond the buffer is
 * dropped. A classic sender halves on a drop, so its buffer decides the
 * trade-off: deep keeps the line full but delay high, shallow keeps delay low
 * but leaves the line idle. An L4S sender is told early, by ECN marks from a
 * shallow threshold: every packet sent while the queue is above it is marked
 * (step marking, as the L queue of RFC 9332's DualQ does). It backs off in
 * proportion to α, the moving average of the marked share (g = 1/16, from 1, as
 * DCTCP, RFC 8257, and Prague do), so the queue stays short and the line nearly
 * full. On a drop it halves like a classic sender, as RFC 9331 §4.3 requires.
 *
 * Simplified: packets are whole; a round always lasts the base RTT, even with
 * a queue; the window grows by INCREASE packets a round, not one segment.
 */
export type L4sScenario = 'classic-deep' | 'classic-shallow' | 'l4s';

export const SCENARIOS: readonly L4sScenario[] = ['classic-deep', 'classic-shallow', 'l4s'];

/** Packets the bottleneck sends per round. */
export const CAPACITY = 100;
/** The base round-trip time, ms: a queue of CAPACITY packets adds one more. */
export const BASE_RTT_MS = 20;
/** Packets the window grows by each round. */
export const INCREASE = 5;
/** The queue above which an L4S router marks instead of waiting to drop. */
export const MARK_THRESHOLD = 5;
export const ROUNDS = 120;
/** The weight of the newest round in α, the sender's moving average of the marked share. */
export const ALPHA_GAIN = 1 / 16;

/** Each scenario's buffer, packets. */
export const BUFFER: Record<L4sScenario, number> = {
  'classic-deep': 100,
  'classic-shallow': 20,
  l4s: 100,
};

export interface Round {
  /** Packets in flight this round. */
  readonly window: number;
  /** Packets waiting at the end of the round. */
  readonly queue: number;
  readonly delayMs: number;
  /** Share of the line used this round, 0–1. */
  readonly used: number;
  readonly dropped: number;
  readonly marked: number;
}

export interface Outcome {
  readonly rounds: readonly Round[];
  readonly averageDelayMs: number;
  readonly maxDelayMs: number;
  /** Share of the line used over the run, %. */
  readonly utilisationPct: number;
  readonly drops: number;
  readonly marks: number;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * `buffer` overrides the scenario's own buffer, packets. `respondToLoss: false`
 * breaks RFC 9331 §4.3 (an L4S sender MUST respond to loss like a classic one)
 * for the "what if a rule broke?" panel: the sender then reacts to marks only.
 * `marksEcn: false` is a bottleneck that does not mark ECN (an ordinary router):
 * no packet is marked, so loss is the only signal.
 */
export function simulate(
  scenario: L4sScenario,
  buffer: number = BUFFER[scenario],
  respondToLoss = true,
  marksEcn = true,
): Outcome {
  let window = CAPACITY;
  // DCTCP starts α at 1 (RFC 8257 §3.3): cautious until the marks say otherwise.
  let alpha = 1;
  const rounds: Round[] = [];
  for (let index = 0; index < ROUNDS; index++) {
    const used = Math.min(1, window / CAPACITY);
    let queue = Math.max(0, window - CAPACITY);
    let dropped = 0;
    if (queue > buffer) {
      dropped = queue - buffer;
      queue = buffer;
    }
    // The line sends this round's packets with the queue standing at `queue` behind them:
    // above the threshold, an L4S router marks every one of them.
    const delivered = Math.min(window, CAPACITY);
    const l4s = scenario === 'l4s';
    const marked = l4s && marksEcn && queue > MARK_THRESHOLD ? delivered : 0;
    if (l4s) alpha = (1 - ALPHA_GAIN) * alpha + ALPHA_GAIN * (marked / delivered);
    const roundWindow = window;
    if (dropped > 0 && respondToLoss) {
      // A loss halves the window, for classic and L4S senders alike.
      window = Math.max(1, Math.floor(window / 2));
    } else if (marked > 0) {
      // A marked round: cwnd × (1 − α/2), after this round's growth.
      window = Math.max(1, window + INCREASE - Math.ceil((window * alpha) / 2));
    } else {
      window += INCREASE;
    }
    rounds.push({
      window: roundWindow,
      queue,
      delayMs: round1((queue / CAPACITY) * BASE_RTT_MS),
      used,
      dropped,
      marked,
    });
  }
  // The first rounds are the start, not the steady state.
  const steady = rounds.slice(20);
  return {
    rounds,
    averageDelayMs: round1(steady.reduce((sum, r) => sum + r.delayMs, 0) / steady.length),
    maxDelayMs: Math.max(...steady.map((r) => r.delayMs)),
    utilisationPct: round1((steady.reduce((sum, r) => sum + r.used, 0) / steady.length) * 100),
    drops: steady.reduce((sum, r) => sum + r.dropped, 0),
    marks: steady.reduce((sum, r) => sum + r.marked, 0),
  };
}

/** The first drop of a run: the window that overflowed, the window after it, and how full that leaves the line. */
export function afterFirstDrop(scenario: L4sScenario): {
  readonly before: number;
  readonly after: number;
  readonly usedPct: number;
} {
  const { rounds } = simulate(scenario);
  const at = rounds.findIndex((round) => round.dropped > 0);
  const next = rounds[at + 1]!;
  return {
    before: rounds[at]!.window,
    after: next.window,
    usedPct: Math.round(next.used * 100),
  };
}
