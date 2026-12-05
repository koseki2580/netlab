/**
 * Challenges for the TCP congestion lesson (REQ-449, REQ-450): goals reached
 * with the "try it" panel's two controls, the initial ssthresh and the round
 * in which a segment is lost. Each is checked by the lesson's own sender model,
 * `runCongestionTry` (the engine's `TcpCongestionControl`), on the current
 * settings; the scripted trace above it is not involved.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  runCongestionTry,
  TRY_ROUNDS,
  TRY_SSTHRESH_OPTIONS,
  type CongestionTryRound,
  type CongestionTrySettings,
} from '../simulation/tcpCongestionTry';

/** The earliest loss round the timeout challenge accepts. */
export const LATE_TIMEOUT_FROM_ROUND = 3;
/** The ssthresh a fast retransmit must set for the halving challenge, in bytes. */
export const HALVE_TARGET = 8000;

const lossRoundOf = (settings: CongestionTrySettings, rounds: readonly CongestionTryRound[]) =>
  settings.lossRound === null ? undefined : rounds.find((r) => r.round === settings.lossRound);

const setsTarget = (row: CongestionTryRound | undefined) =>
  row?.outcome === 'fast-retransmit' && row.ssthreshAfter === HALVE_TARGET;

/**
 * The earliest round in which a lost segment makes fast retransmit set
 * ssthresh to the target, over every ssthresh the panel offers: searched with
 * the model, as `reached` is.
 */
export const EARLIEST_HALVE_ROUND: number = (() => {
  for (let round = 1; round <= TRY_ROUNDS; round += 1) {
    for (const ssthresh of TRY_SSTHRESH_OPTIONS) {
      const rows = runCongestionTry({ ssthresh, lossRound: round });
      if (setsTarget(rows[round - 1])) return round;
    }
  }
  return TRY_ROUNDS + 1;
})();

/** The smallest offered ssthresh that reaches the halving goal in the earliest round. */
const HALVE_SSTHRESH: number =
  TRY_SSTHRESH_OPTIONS.find((ssthresh) =>
    setsTarget(
      runCongestionTry({ ssthresh, lossRound: EARLIEST_HALVE_ROUND })[EARLIEST_HALVE_ROUND - 1],
    ),
  ) ?? 0;

const windowsUpTo = (rows: readonly CongestionTryRound[], round: number) =>
  rows
    .filter((r) => r.round <= round)
    .map((r) => r.segments)
    .join(', ');

export function tcpCongestionChallenges(settings: CongestionTrySettings): Challenge[] {
  const rows = runCongestionTry(settings);
  const loss = lossRoundOf(settings, rows);

  const lateTimeout =
    loss !== undefined && loss.round >= LATE_TIMEOUT_FROM_ROUND && loss.outcome === 'timeout';
  const halved = loss !== undefined && setsTarget(loss) && loss.round === EARLIEST_HALVE_ROUND;

  // The reference run for the estimate's explanations: the reaching setting.
  const reference = runCongestionTry({
    ssthresh: HALVE_SSTHRESH,
    lossRound: EARLIEST_HALVE_ROUND,
  });
  const referenceLoss = reference[EARLIEST_HALVE_ROUND - 1];
  const flightSegments = (referenceLoss?.inflightAtLoss ?? 0) / 1000;
  const referenceWindows = windowsUpTo(reference, EARLIEST_HALVE_ROUND);

  return [
    {
      id: 'late-timeout',
      goal: {
        en: `Lose a segment in round ${LATE_TIMEOUT_FROM_ROUND} or later, and make the sender find out by a timeout, not by fast retransmit.`,
        ja: `${LATE_TIMEOUT_FROM_ROUND} 回目以降の往復でセグメントを 1 つ失わせ、送信側が高速再送ではなくタイムアウトで気づくようにしてください。`,
      },
      hint: {
        en: 'Duplicate ACKs come only from the segments sent after the lost one, in the same window. What keeps that window small for longer?',
        ja: '重複 ACK を返すのは、同じウィンドウで失われたセグメントの後に送ったセグメントだけです。そのウィンドウを長く小さいままにするのは何でしょうか？',
      },
      reached: lateTimeout,
      // RFC 5681 §3.2: fast retransmit needs three duplicate ACKs; without them the
      // retransmission timer (RFC 6298) fires, and cwnd drops to one segment (RFC 5681 §3.1).
      why:
        lateTimeout && loss
          ? {
              en: `In round ${loss.round} cwnd was ${loss.cwndBefore} B, so only ${loss.segments} segments went out. Only the ${loss.dupAcks} sent after the lost one reached the receiver, so only ${loss.dupAcks} duplicate ACKs came back, and fast retransmit needs three. The sender waited for its timer: ssthresh = max(${loss.inflightAtLoss} ÷ 2, 2 × 1000) = ${loss.ssthreshAfter} B and cwnd = 1 MSS. The window was this small because ssthresh ${settings.ssthresh} B ended slow start early: above it, cwnd grows by only about one MSS per round trip (${windowsUpTo(rows, loss.round)} segments per round).`,
              ja: `${loss.round} 回目の往復で cwnd は ${loss.cwndBefore} B だったので、送れたのは ${loss.segments} セグメントだけです。受信側に届いたのは失われたものの後に送った ${loss.dupAcks} 個だけなので、重複 ACK も ${loss.dupAcks} 個しか返りません。高速再送には 3 個必要です。送信側はタイマー切れを待ち、ssthresh = max(${loss.inflightAtLoss} ÷ 2, 2 × 1000) = ${loss.ssthreshAfter} B、cwnd = 1 MSS になりました。ウィンドウがここまで小さかったのは、ssthresh ${settings.ssthresh} B でスロースタートが早く終わったからです。それを超えると cwnd は 1 往復に約 1 MSS しか増えません（往復ごとに ${windowsUpTo(rows, loss.round)} セグメント）。`,
            }
          : {
              en: 'Fast retransmit needs three duplicate ACKs, and only the segments sent after the lost one, in the same window, can bring them back.',
              ja: '高速再送には重複 ACK が 3 つ必要です。それを返せるのは、同じウィンドウで失われたセグメントの後に送ったセグメントだけです。',
            },
    },
    {
      id: 'halve-to-8000',
      goal: {
        en: `Find the earliest round in which a lost segment makes fast retransmit set ssthresh to ${HALVE_TARGET} B, and lose it there.`,
        ja: `失われたセグメントによって高速再送が ssthresh を ${HALVE_TARGET} B にする、いちばん早い往復を見つけ、そこで失わせてください。`,
      },
      hint: {
        en: 'At a fast retransmit, ssthresh becomes half of what is in flight. How much must be in flight, and how fast can the window grow to that?',
        ja: '高速再送のとき、ssthresh は送信中の量の半分になります。どれだけ送信中である必要があり、ウィンドウはどれだけ速くそこまで増やせるでしょうか？',
      },
      reached: halved,
      // RFC 5681 equation (4): ssthresh = max(FlightSize / 2, 2 * SMSS); §3.1: slow start
      // about doubles cwnd per round trip while cwnd < ssthresh.
      why:
        halved && loss
          ? {
              en: `ssthresh = max(${loss.inflightAtLoss} ÷ 2, 2 × 1000) = ${loss.ssthreshAfter} B: ${loss.segments} segments were in flight in round ${loss.round}. From 2 segments, slow start doubles the window each round (${windowsUpTo(rows, loss.round)}) as long as cwnd stays below ssthresh, here ${settings.ssthresh} B, so round ${loss.round} is the first with ${loss.segments} segments in flight.`,
              ja: `ssthresh = max(${loss.inflightAtLoss} ÷ 2, 2 × 1000) = ${loss.ssthreshAfter} B。${loss.round} 回目の往復で ${loss.segments} セグメントが送信中でした。cwnd が ssthresh（ここでは ${settings.ssthresh} B）より小さい間、スロースタートは 2 セグメントからウィンドウを往復ごとに 2 倍にします（${windowsUpTo(rows, loss.round)}）。だから ${loss.segments} セグメントが送信中になる最初の往復が ${loss.round} 回目です。`,
            }
          : {
              en: 'ssthresh becomes half of what is in flight, and the window doubles each round only while it is below ssthresh.',
              ja: 'ssthresh は送信中の量の半分になります。ウィンドウが往復ごとに 2 倍になるのは、ssthresh より小さい間だけです。',
            },
      estimate: {
        unit: { en: '(round)', ja: '回目' },
        value: EARLIEST_HALVE_ROUND,
        // Zero: rounds are whole numbers, and doubling from 2 segments gives the
        // answer exactly; one round off is a different window altogether.
        tolerance: 0,
        question: {
          en: `First, estimate: in which round, at the earliest, can a lost segment make fast retransmit set ssthresh to ${HALVE_TARGET} B? (cwnd starts at 2 segments of 1000 B; rounds 1–${TRY_ROUNDS}.)`,
          ja: `まず予想：失われたセグメントで高速再送が ssthresh を ${HALVE_TARGET} B にできるのは、早くて何回目の往復？（cwnd は 1000 B のセグメント 2 個から。1〜${TRY_ROUNDS} 回目）`,
        },
        gapLow: {
          en: `Too early: ssthresh becomes half of what is in flight, so ${HALVE_TARGET} B needs ${flightSegments} segments in flight, not ${HALVE_TARGET / 1000}. From 2 segments, slow start reaches that in round ${EARLIEST_HALVE_ROUND} at the soonest: ${referenceWindows}.`,
          ja: `早すぎます。ssthresh は送信中の量の半分になるので、${HALVE_TARGET} B には ${HALVE_TARGET / 1000} ではなく ${flightSegments} セグメントの送信中が必要です。2 セグメントから始めるスロースタートでは、早くても ${EARLIEST_HALVE_ROUND} 回目です（${referenceWindows}）。`,
        },
        gapHigh: {
          en: `Later than needed: slow start doubles the window each round while cwnd is below ssthresh. With the initial ssthresh at ${HALVE_SSTHRESH} B or more, the windows are ${referenceWindows} segments, so ${flightSegments} are in flight in round ${EARLIEST_HALVE_ROUND}. Only a low ssthresh, which switches to congestion avoidance's one MSS per round, makes it later.`,
          ja: `必要より遅い値です。cwnd が ssthresh より小さい間、スロースタートはウィンドウを往復ごとに 2 倍にします。ssthresh の初期値が ${HALVE_SSTHRESH} B 以上ならウィンドウは ${referenceWindows} セグメントと増え、${EARLIEST_HALVE_ROUND} 回目で ${flightSegments} セグメントが送信中になります。遅くなるのは、ssthresh が低くて 1 往復に 1 MSS の輻輳回避に切り替わるときだけです。`,
        },
        gap: {
          en: `ssthresh is half of what is in flight: ${HALVE_TARGET} B needs ${flightSegments} segments in flight, and slow start doubles from 2 (${referenceWindows}), so round ${EARLIEST_HALVE_ROUND}.`,
          ja: `ssthresh は送信中の量の半分です。${HALVE_TARGET} B には ${flightSegments} セグメントの送信中が必要で、スロースタートは 2 から 2 倍ずつ増える（${referenceWindows}）ので ${EARLIEST_HALVE_ROUND} 回目です。`,
        },
      },
    },
  ];
}
