/**
 * The TCP congestion lesson's "try it" model (REQ-449): the lesson's sender,
 * `TcpCongestionControl` with the lesson's MSS and initial window, run round by
 * round with the learner's initial ssthresh and one lost segment. The scripted
 * trace on the page is separate and unchanged.
 */
import { TcpCongestionControl } from '../../src/layers/l4-transport/TcpCongestionControl';
import type { TcpCongestionState } from '../../src/types/tcp-congestion';

/** The lesson's MSS, in bytes. */
export const CONGESTION_MSS = 1000;
const MSS = CONGESTION_MSS;

/** The first cwnd, in segments; the flow-control lesson starts at the same. */
export const CONGESTION_IW_SEGMENTS = 2;

/** How many round trips the try-it run lasts. */
export const TRY_ROUNDS = 8;
/** The initial ssthresh values offered, in bytes: from the 2-MSS floor up. */
export const TRY_SSTHRESH_OPTIONS: readonly number[] = [
  2000, 3000, 4000, 6000, 8000, 12000, 16000, 24000, 32000,
];

export interface CongestionTrySettings {
  /** The initial ssthresh, in bytes. */
  readonly ssthresh: number;
  /** The round whose first segment is lost, or null for none. */
  readonly lossRound: number | null;
}

export const TRY_DEFAULTS: CongestionTrySettings = { ssthresh: 8000, lossRound: 4 };

/** One round trip of the try-it run. */
export interface CongestionTryRound {
  readonly round: number;
  /** Segments sent this round: as many whole MSS as cwnd allows. */
  readonly segments: number;
  readonly cwndBefore: number;
  readonly ssthreshBefore: number;
  readonly phaseBefore: TcpCongestionState['phase'];
  /** All acknowledged; or the first segment lost, and how the sender found out. */
  readonly outcome: 'acked' | 'fast-retransmit' | 'timeout';
  /** Duplicate ACKs that came back (loss round only). */
  readonly dupAcks: number;
  /** Bytes in flight when the loss was acted on (loss round only). */
  readonly inflightAtLoss: number;
  readonly cwndAfter: number;
  readonly ssthreshAfter: number;
}

/**
 * The lesson's sender (`TcpCongestionControl`, the same MSS and initial window)
 * run for a few round trips with the learner's initial ssthresh and one lost
 * segment. Each round sends as many whole segments as cwnd allows. In the loss
 * round the first segment is lost: every later segment of the round arrives and
 * brings back a duplicate ACK; three of them trigger fast retransmit (RFC 5681
 * §3.2), fewer leave the sender waiting for its retransmission timer (RFC 6298).
 * Then the resent segment arrives and one cumulative ACK covers the round.
 */
export function runCongestionTry(settings: CongestionTrySettings): CongestionTryRound[] {
  const control = new TcpCongestionControl({
    mss: MSS,
    iwSegments: CONGESTION_IW_SEGMENTS,
    initialSsthresh: settings.ssthresh,
  });
  const rounds: CongestionTryRound[] = [];
  let seq = 1;
  let step = 0;
  for (let round = 1; round <= TRY_ROUNDS; round += 1) {
    const before = control.state;
    const segments = Math.max(1, Math.floor(before.cwnd / MSS));
    const first = seq;
    for (let i = 0; i < segments; i += 1) {
      control.onSegmentSent(seq, MSS, (step += 1));
      seq += MSS;
    }
    let outcome: CongestionTryRound['outcome'] = 'acked';
    let dupAcks = 0;
    let inflightAtLoss = 0;
    if (round === settings.lossRound) {
      inflightAtLoss = control.state.inflight;
      dupAcks = segments - 1;
      for (let i = 0; i < dupAcks; i += 1) control.onDupAck(first, (step += 1));
      if (control.state.phase === 'fast-recovery') {
        outcome = 'fast-retransmit';
      } else {
        outcome = 'timeout';
        control.onRto(first, (step += 1));
      }
      control.onAckReceived(seq, 100, (step += 1));
    } else {
      for (let ack = first + MSS; ack <= seq; ack += MSS) {
        control.onAckReceived(ack, 100, (step += 1));
      }
    }
    const after = control.state;
    rounds.push({
      round,
      segments,
      cwndBefore: before.cwnd,
      ssthreshBefore: before.ssthresh,
      phaseBefore: before.phase,
      outcome,
      dupAcks,
      inflightAtLoss,
      cwndAfter: after.cwnd,
      ssthreshAfter: after.ssthresh,
    });
  }
  return rounds;
}

/** How the sender learns of the loss in the chosen round (REQ-716), from the model run. */
export function tryAnswer(settings: CongestionTrySettings): CongestionTryRound['outcome'] {
  if (settings.lossRound === null) return 'acked';
  return runCongestionTry(settings)[settings.lossRound - 1]?.outcome ?? 'acked';
}
