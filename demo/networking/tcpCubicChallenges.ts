/** REQ-449 — the CUBIC and RACK-TLP lesson's challenges, checked by its model (TC-2640). */
import type { Challenge } from '../components/LessonChallenges';
import {
  ALPHA_CUBIC,
  WC_DEL_ACK_MS,
  cubicRecovery,
  renoRecovery,
  tailLoss,
  windowPackets,
} from './tcpCubic';

export interface TcpCubicChallengeState {
  /** The path's bandwidth, bits per second. */
  readonly bps: number;
  readonly rttMs: number;
  /** The tail-loss part's SRTT and segments lost at the end. */
  readonly srttMs: number;
  readonly lost: number;
}

/** The bandwidth the "under a minute" challenge holds fixed. */
const FAST_BPS = 10e9;
const MINUTE_S = 60;
/** The round-trip slider: its lowest value and its step, ms. */
export const RTT_MIN_MS = 5;
export const RTT_MAX_MS = 200;
export const RTT_STEP_MS = 1;
/** The no-head-start challenge's limit on SRTT, ms. */
const SRTT_LIMIT_MS = 500;

const packets = (value: number) => Math.round(value).toLocaleString('en');
const secondsEn = (value: number) => `${value.toFixed(1)} s`;
const secondsJa = (value: number) => `${value.toFixed(1)} 秒`;
const speed = (bps: number) => (bps >= 1e9 ? `${bps / 1e9} Gb/s` : `${bps / 1e6} Mb/s`);

const renoSecondsAt = (rttMs: number) =>
  renoRecovery(windowPackets(FAST_BPS, rttMs), rttMs).seconds;
/** The longest round trip on the slider at which Reno recovers in under a minute at FAST_BPS (11 ms). */
function longestRttUnderMinute(): number {
  let rtt = RTT_MIN_MS;
  while (renoSecondsAt(rtt + RTT_STEP_MS) < MINUTE_S) rtt += RTT_STEP_MS;
  return rtt;
}
const MINUTE_RTT_MS = longestRttUnderMinute();

export function tcpCubicChallenges(state: TcpCubicChallengeState): Challenge[] {
  const w = windowPackets(state.bps, state.rttMs);
  const reno = renoRecovery(w, state.rttMs);
  const cubic = cubicRecovery(w, state.rttMs);
  const tail = tailLoss(state.srttMs, state.lost);
  // One slider step longer, for the "longest round trip" goal.
  const longerRtt = state.rttMs + RTT_STEP_MS;
  const longerW = windowPackets(state.bps, longerRtt);
  const longerReno = renoRecovery(longerW, longerRtt);

  return [
    {
      id: 'reno-first',
      goal: {
        en: 'Find a path on which Reno gets its window back before CUBIC does.',
        ja: 'Reno のほうが CUBIC より先にウィンドウを取り戻す経路を見つけてください。',
      },
      hint: {
        en: 'CUBIC’s curve runs on clock time, but its Reno-friendly estimate W_est grows per round trip. On what kind of path does W_est decide?',
        ja: 'CUBIC の 3 次曲線は時計の時間で進みますが、Reno 相当の見積もり W_est は往復ごとに増えます。W_est が決め手になるのはどんな経路ですか？',
      },
      reached: reno.seconds < cubic.seconds,
      why: {
        en: `${speed(state.bps)} and ${state.rttMs} ms: the window is only ${packets(w)} packets and a round trip is short, so Reno’s one packet per round trip from ${packets(reno.after)} is back in ${secondsEn(reno.seconds)}. CUBIC starts higher, at ${packets(cubic.after)}, but its W_est climbs only about ${ALPHA_CUBIC.toFixed(2)} packets per round trip, so it needs ${secondsEn(cubic.seconds)}: the same throughput as Reno is what RFC 9438 aims for on such paths.`,
        ja: `${speed(state.bps)}、${state.rttMs} ms では、ウィンドウは ${packets(w)} パケットしかなく往復も短いので、${packets(reno.after)} から 1 往復に 1 パケットずつ増える Reno は ${secondsJa(reno.seconds)} で戻ります。CUBIC は ${packets(cubic.after)} と高いところから始まりますが、W_est は 1 往復に約 ${ALPHA_CUBIC.toFixed(2)} パケットしか増えないので ${secondsJa(cubic.seconds)} かかります。こうした経路で Reno と同じスループットにすることが、RFC 9438 のねらいです。`,
      },
    },
    {
      id: 'reno-minute',
      goal: {
        en: `Keep ${speed(FAST_BPS)} and find the longest round trip that still brings Reno’s recovery under one minute.`,
        ja: `${speed(FAST_BPS)} のまま、Reno が戻るまでの時間を 1 分未満にできる最も長い往復時間を見つけてください。`,
      },
      hint: {
        en: 'A longer round trip makes the window bigger and each round trip slower, so Reno’s recovery grows with the square of the round trip. At 100 ms it is about 69 min: by how much must the round trip shrink to make that a minute?',
        ja: '往復時間が長いと、ウィンドウは大きくなり、1 往復も遅くなるので、Reno の回復時間は往復時間の 2 乗に比例します。100 ms で約 69 分なら、1 分にするには往復時間を何分の 1 にすればよいですか？',
      },
      reached: state.bps === FAST_BPS && reno.seconds < MINUTE_S && longerReno.seconds >= MINUTE_S,
      why: {
        en: `At ${state.rttMs} ms the window is ${packets(w)} packets; Reno must win back ${packets(w - reno.after)} of them at one per ${state.rttMs} ms round trip: ${secondsEn(reno.seconds)}. At ${longerRtt} ms the window is ${packets(longerW)} and it takes ${secondsEn(longerReno.seconds)}, no longer under a minute. Both the window and the round trip grow with the RTT, so Reno’s recovery grows with its square: 69 min at 100 ms needs a round trip about √69 ≈ 8 times shorter. That is why a long fat path needs CUBIC (${secondsEn(cubic.seconds)} at ${state.rttMs} ms).`,
        ja: `${state.rttMs} ms ならウィンドウは ${packets(w)} パケットで、Reno は ${packets(w - reno.after)} パケットを 1 往復（${state.rttMs} ms）に 1 つずつ取り戻すので ${secondsJa(reno.seconds)} です。${longerRtt} ms にするとウィンドウは ${packets(longerW)} パケットになり、${secondsJa(longerReno.seconds)} かかって 1 分未満ではなくなります。ウィンドウも 1 往復の時間も往復時間に比例するので、Reno の回復時間は往復時間の 2 乗で伸びます。100 ms で 69 分なら、往復時間を約 √69 ≈ 8 分の 1 にする必要があります。だから遠くて速い経路には CUBIC（${state.rttMs} ms なら ${secondsJa(cubic.seconds)}）が要ります。`,
      },
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: MINUTE_RTT_MS,
        // One slider step: the square-law estimate 100 ms ÷ √69 ≈ 12 ms is right but for the strict
        // "under", since 12 ms gives exactly a minute.
        tolerance: RTT_STEP_MS,
        question: {
          en: `First, estimate: at ${speed(FAST_BPS)}, what is the longest round trip, in ms, that brings Reno back in under a minute? (The slider runs from ${RTT_MIN_MS} to ${RTT_MAX_MS} ms.)`,
          ja: `まず予想：${speed(FAST_BPS)} で、Reno が 1 分未満で戻る最も長い往復時間は何 ms？（スライダーは ${RTT_MIN_MS}〜${RTT_MAX_MS} ms）`,
        },
        gapLow: {
          en: `Too short: shrinking the round trip helps twice, because the window (packets per round trip) and the time per round trip both shrink with it, so Reno’s recovery falls with the square of the round trip, not in proportion. 69 min at 100 ms needs a round trip √69 ≈ 8 times shorter, not 69 times: about 12 ms, and 12 ms gives exactly ${secondsEn(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))}, so the model’s answer is ${MINUTE_RTT_MS} ms (${secondsEn(renoSecondsAt(MINUTE_RTT_MS))}).`,
          ja: `短すぎます。往復時間を縮めると、ウィンドウ（1 往復で送るパケット数）と 1 往復の時間の両方が小さくなるので、Reno の回復時間は往復時間に比例してではなく、その 2 乗で縮みます。100 ms で 69 分なら、往復時間は 69 分の 1 ではなく √69 ≈ 8 分の 1 で足り、約 12 ms です。12 ms ではちょうど ${secondsJa(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))}になるので、モデルの答えは ${MINUTE_RTT_MS} ms（${secondsJa(renoSecondsAt(MINUTE_RTT_MS))}）です。`,
        },
        gapHigh: {
          en: `Too long: Reno’s recovery grows with the square of the round trip, so it climbs past a minute quickly: at 12 ms it is already exactly ${secondsEn(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))}, not under a minute, and every longer round trip is slower still. The model’s answer is ${MINUTE_RTT_MS} ms (${secondsEn(renoSecondsAt(MINUTE_RTT_MS))}).`,
          ja: `長すぎます。Reno の回復時間は往復時間の 2 乗で伸びるので、すぐに 1 分を超えます。12 ms ですでにちょうど ${secondsJa(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))}で 1 分未満ではなく、それより長い往復時間ではさらに遅くなります。モデルの答えは ${MINUTE_RTT_MS} ms（${secondsJa(renoSecondsAt(MINUTE_RTT_MS))}）です。`,
        },
        gap: {
          en: `Reno’s recovery grows with the square of the round trip, not in proportion: the window (packets per round trip) and the time per round trip both grow with it. 69 min at 100 ms needs 100 ÷ √69 ≈ 12 ms, and 12 ms gives exactly ${secondsEn(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))} — not under a minute — so the model’s answer is ${MINUTE_RTT_MS} ms (${secondsEn(renoSecondsAt(MINUTE_RTT_MS))}).`,
          ja: `Reno の回復時間は往復時間に比例するのではなく、その 2 乗で伸びます。ウィンドウ（1 往復で送るパケット数）も 1 往復の時間も、往復時間とともに大きくなるからです。100 ms で 69 分なら 100 ÷ √69 ≈ 12 ms ですが、12 ms ではちょうど ${secondsJa(renoSecondsAt(MINUTE_RTT_MS + RTT_STEP_MS))}になり、1 分未満ではありません。そのためモデルの答えは ${MINUTE_RTT_MS} ms（${secondsJa(renoSecondsAt(MINUTE_RTT_MS))}）です。`,
        },
      },
    },
    {
      id: 'no-head-start',
      goal: {
        en: `Make the tail-loss probe fire at the same moment as the retransmission timeout, with an SRTT under ${SRTT_LIMIT_MS} ms.`,
        ja: `SRTT を ${SRTT_LIMIT_MS} ms 未満にしたまま、テールロスプローブが再送タイムアウトと同じ瞬間に送られるようにしてください。`,
      },
      hint: {
        en: 'The PTO is 2 × SRTT, never more than the RTO. Is anything ever added to 2 × SRTT?',
        ja: 'PTO は 2 × SRTT で、RTO を超えることはありません。2 × SRTT に何かが足されることはありますか？',
      },
      reached:
        tail.tlp.firstResendMs === tail.rtoOnly.firstResendMs && state.srttMs < SRTT_LIMIT_MS,
      why: {
        en: `With ${state.lost} segment lost, only one is in flight, so the PTO is 2 × ${state.srttMs} + ${WC_DEL_ACK_MS} = ${2 * state.srttMs + WC_DEL_ACK_MS} ms — no less than the RTO of ${tail.rtoMs} ms, and the PTO is never longer than the RTO, so it is ${tail.ptoMs} ms. Probe and timeout both fire at ${tail.tlp.firstResendMs} ms: TLP gains nothing once the PTO (2 × SRTT + ${WC_DEL_ACK_MS} ms for a single segment) reaches the RTO’s 1 s floor.`,
        ja: `失われたのが ${state.lost} セグメントで送りっぱなしが 1 つだけなので、PTO は 2 × ${state.srttMs} + ${WC_DEL_ACK_MS} = ${2 * state.srttMs + WC_DEL_ACK_MS} ms です。これは RTO の ${tail.rtoMs} ms 以上で、PTO は RTO を超えないので ${tail.ptoMs} ms になります。プローブもタイムアウトも ${tail.tlp.firstResendMs} ms に送られます。PTO（1 セグメントなら 2 × SRTT + ${WC_DEL_ACK_MS} ms）が RTO の下限 1 秒に届くと、TLP の利点はなくなります。`,
      },
    },
  ];
}
