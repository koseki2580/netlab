/**
 * The TCP options lesson's challenges (REQ-449): goals reached with the
 * lesson's own controls (the round trip, the stripped option, the lost
 * segments). Every `reached` and every number in `why` comes from the model
 * in tcpOptions.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  LINK_BPS,
  MAX_UNSCALED_WINDOW,
  WINDOW_SEGMENTS,
  cumulativeAck,
  maxSackBlocks,
  sackBlocks,
  scaledWindow,
  transfer,
} from './tcpOptions';

/** The lesson's controls. */
export interface TcpOptionsState {
  /** The explored round trip, ms (the slider: 5..300 in steps of 5). */
  readonly rttMs: number;
  /** Does a middlebox strip the window scale option? */
  readonly stripped: boolean;
  /** The lost segments of the SACK window. */
  readonly lost: readonly number[];
}

/** The round-trip slider's step, ms. */
export const RTT_STEP_MS = 5;
/** The rate the stripped-option challenge asks for, bit/s. */
const TARGET_BPS = 10_000_000;
/** The shift the window scale challenge asks for. */
const TARGET_SHIFT = 10;
/** The SACK blocks one ACK holds without timestamps. */
const BLOCK_LIMIT = maxSackBlocks(false);

/** The round-trip slider's longest value, ms. */
const RTT_MAX_MS = 300;

const pathAt = (rttMs: number, stripped: boolean) =>
  transfer(LINK_BPS, rttMs, { offered: true, stripped });
/** Every round trip on the slider, ms, shortest first. */
const RTTS = Array.from({ length: RTT_MAX_MS / RTT_STEP_MS }, (_, i) => (i + 1) * RTT_STEP_MS);

/** The values that reach the challenges, by the model (REQ-450): 50 ms, 270 ms and 5 losses. */
export const STRIPPED_LONGEST_RTT_MS = [...RTTS]
  .reverse()
  .find((rttMs) => pathAt(rttMs, true).throughputBps >= TARGET_BPS)!;
export const SHIFT_TEN_RTT_MS = RTTS.find(
  (rttMs) => pathAt(rttMs, false).shiftNeeded === TARGET_SHIFT,
)!;
/** Losses spaced apart (1, 3, 5, …) each start a block of their own: the fewest that overflow one ACK. */
export const FEWEST_LOSSES = Array.from({ length: WINDOW_SEGMENTS }, (_, i) => i + 1).find(
  (count) =>
    sackBlocks(
      WINDOW_SEGMENTS,
      Array.from({ length: count }, (_, i) => 2 * i + 1),
      WINDOW_SEGMENTS,
    ).length > BLOCK_LIMIT,
)!;

/** Bytes 1 Gbit/s keeps in flight per ms of round trip. */
const BYTES_PER_MS = LINK_BPS / 8 / 1000;

const mbit = (bps: number) => `${(bps / 1e6).toFixed(1)} Mbit/s`;
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;
const bytesEn = (n: number) => n.toLocaleString('en');

export function tcpOptionsChallenges(state: TcpOptionsState): Challenge[] {
  const path = (rttMs: number, stripped: boolean) =>
    transfer(LINK_BPS, rttMs, { offered: true, stripped });
  const now = path(state.rttMs, state.stripped);

  // 1. Option stripped: the longest round trip that still gets 10 Mbit/s.
  const longer = path(state.rttMs + RTT_STEP_MS, true);
  const longestTen =
    state.stripped && now.throughputBps >= TARGET_BPS && longer.throughputBps < TARGET_BPS;

  // 2. Scaling on: the shortest round trip that needs shift 10.
  const shorter = path(Math.max(RTT_STEP_MS, state.rttMs - RTT_STEP_MS), false);
  const shortestTen =
    !state.stripped &&
    now.shiftNeeded === TARGET_SHIFT &&
    (state.rttMs === RTT_STEP_MS || shorter.shiftNeeded !== TARGET_SHIFT);

  // 3. More blocks than one ACK can carry, with as few losses as that takes.
  const sorted = [...state.lost].sort((a, b) => a - b);
  const allBlocks = sackBlocks(WINDOW_SEGMENTS, sorted, WINDOW_SEGMENTS);
  const tooMany = allBlocks.length > BLOCK_LIMIT && sorted.length === BLOCK_LIMIT + 1;
  const ack = cumulativeAck(WINDOW_SEGMENTS, sorted);
  const blockBytes = 2 + 8 * BLOCK_LIMIT;

  return [
    {
      id: 'stripped-longest',
      goal: {
        en: `With a middlebox stripping the window scale option, find the longest round trip, in ${RTT_STEP_MS} ms steps, at which the download still reaches ${TARGET_BPS / 1e6} Mbit/s.`,
        ja: `途中の機器がウィンドウスケールのオプションを消す状態で、ダウンロードがまだ ${TARGET_BPS / 1e6} Mbit/s に届く最長の往復時間を ${RTT_STEP_MS} ms 単位で見つけてください。`,
      },
      hint: {
        en: 'Without scaling the window cannot grow. How much is in flight, and how often can the sender send it?',
        ja: 'スケールがなければウィンドウは大きくなれません。一度に送れるのは何バイトで、それを何秒ごとに送れるでしょう。',
      },
      reached: longestTen,
      why: {
        en: `Scaling is off, so at most ${bytesEn(MAX_UNSCALED_WINDOW)} bytes are in flight per round trip: ${bytesEn(MAX_UNSCALED_WINDOW)} × 8 bits ÷ ${state.rttMs / 1000} s = ${mbit(now.throughputBps)}. At ${state.rttMs + RTT_STEP_MS} ms the same window gives only ${mbit(longer.throughputBps)}.`,
        ja: `スケールが使われないので、1 往復に送れるのは最大 ${bytesEn(MAX_UNSCALED_WINDOW)} バイトです。${bytesEn(MAX_UNSCALED_WINDOW)} × 8 ビット ÷ ${state.rttMs / 1000} 秒 = ${mbit(now.throughputBps)} になります。${state.rttMs + RTT_STEP_MS} ms では、同じウィンドウで ${mbit(longer.throughputBps)} しか出ません。`,
      },
      // Tolerance 5 ms (one slider step): a correct calculation gives 52.4 ms,
      // between the 50 and 55 ms steps.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: STRIPPED_LONGEST_RTT_MS,
        tolerance: RTT_STEP_MS,
        question: {
          en: `First, estimate: with window scaling stripped, the longest round trip at which the download still reaches ${TARGET_BPS / 1e6} Mbit/s, in ms?`,
          ja: `まず予想：ウィンドウスケールが消されたとき、ダウンロードが ${TARGET_BPS / 1e6} Mbit/s に届く最長の往復時間は何 ms？`,
        },
        gapLow: {
          en: `The window is in bytes and the rate in bits: ${bytesEn(MAX_UNSCALED_WINDOW)} bytes are ${bytesEn(MAX_UNSCALED_WINDOW * 8)} bits, and ${TARGET_BPS / 1e6} Mbit/s sends them in ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms. Any round trip up to that still delivers a full window per trip; the last ${RTT_STEP_MS} ms step within it is ${STRIPPED_LONGEST_RTT_MS} ms.`,
          ja: `ウィンドウはバイト、速さはビットで数えます。${bytesEn(MAX_UNSCALED_WINDOW)} バイトは ${bytesEn(MAX_UNSCALED_WINDOW * 8)} ビットで、${TARGET_BPS / 1e6} Mbit/s で送ると ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms です。往復時間がそれ以内なら、1 往復ごとにウィンドウ 1 つ分が届きます。それ以内の最後の ${RTT_STEP_MS} ms 刻みは ${STRIPPED_LONGEST_RTT_MS} ms です。`,
        },
        gapHigh: {
          en: `With the option stripped the window cannot grow past ${bytesEn(MAX_UNSCALED_WINDOW)} bytes, whatever the 1 Gbit/s link could carry, so the round trip alone sets the rate: ${bytesEn(MAX_UNSCALED_WINDOW)} × 8 bits ÷ ${TARGET_BPS / 1e6} Mbit/s = ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms. At ${STRIPPED_LONGEST_RTT_MS + RTT_STEP_MS} ms the same window gives under ${TARGET_BPS / 1e6} Mbit/s.`,
          ja: `オプションが消されると、1 Gbit/s の回線がどれだけ運べても、ウィンドウは ${bytesEn(MAX_UNSCALED_WINDOW)} バイトより大きくなれません。速さは往復時間だけで決まり、${bytesEn(MAX_UNSCALED_WINDOW)} × 8 ビット ÷ ${TARGET_BPS / 1e6} Mbit/s = ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms です。${STRIPPED_LONGEST_RTT_MS + RTT_STEP_MS} ms では同じウィンドウで ${TARGET_BPS / 1e6} Mbit/s に届きません。`,
        },
        gap: {
          en: `Without scaling the window stops at ${bytesEn(MAX_UNSCALED_WINDOW)} bytes, whatever the 1 Gbit/s link could carry, so the round trip alone sets the rate: ${bytesEn(MAX_UNSCALED_WINDOW)} × 8 bits ÷ ${TARGET_BPS / 1e6} Mbit/s = ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms, and the last ${RTT_STEP_MS} ms step within it is ${STRIPPED_LONGEST_RTT_MS} ms.`,
          ja: `スケールがなければ、1 Gbit/s の回線がどれだけ運べてもウィンドウは ${bytesEn(MAX_UNSCALED_WINDOW)} バイトで止まるので、速さは往復時間だけで決まります。${bytesEn(MAX_UNSCALED_WINDOW)} × 8 ビット ÷ ${TARGET_BPS / 1e6} Mbit/s = ${((MAX_UNSCALED_WINDOW * 8 * 1000) / TARGET_BPS).toFixed(1)} ms で、それ以内の最後の ${RTT_STEP_MS} ms 刻みは ${STRIPPED_LONGEST_RTT_MS} ms です。`,
        },
      },
    },
    {
      id: 'shift-ten',
      goal: {
        en: `With both ends offering window scaling, find the shortest round trip, in ${RTT_STEP_MS} ms steps, at which 1 Gbit/s needs a shift of ${TARGET_SHIFT}.`,
        ja: `両端がウィンドウスケールを示す状態で、1 Gbit/s を使い切るのにシフト ${TARGET_SHIFT} が必要になる最短の往復時間を ${RTT_STEP_MS} ms 単位で見つけてください。`,
      },
      hint: {
        en: 'Each step of the shift doubles the largest window. Which round trip makes the bandwidth-delay product outgrow shift 9?',
        ja: 'シフトが 1 増えるごとに、最大のウィンドウは 2 倍になります。どの往復時間で帯域幅遅延積がシフト 9 の窓に収まらなくなるでしょう。',
      },
      reached: shortestTen,
      why: {
        en: `At ${state.rttMs} ms, 1 Gbit/s needs ${mb(now.bdpBytes)} in flight, more than ${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} bytes, so the shift must be ${TARGET_SHIFT} (up to ${bytesEn(scaledWindow(TARGET_SHIFT))} bytes). At ${state.rttMs - RTT_STEP_MS} ms the product is ${mb(shorter.bdpBytes)}, and shift ${shorter.shiftNeeded} is enough.`,
        ja: `${state.rttMs} ms では、1 Gbit/s を流し続けるのに ${mb(now.bdpBytes)} が送信中である必要があり、${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} バイトを超えるので、シフトは ${TARGET_SHIFT}（最大 ${bytesEn(scaledWindow(TARGET_SHIFT))} バイト）が必要です。${state.rttMs - RTT_STEP_MS} ms なら帯域幅遅延積は ${mb(shorter.bdpBytes)} で、シフト ${shorter.shiftNeeded} で足ります。`,
      },
      // Tolerance 5 ms (one slider step): a correct calculation gives 268.4 ms,
      // between the 265 and 270 ms steps.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: SHIFT_TEN_RTT_MS,
        tolerance: RTT_STEP_MS,
        question: {
          en: `First, estimate: the shortest round trip at which 1 Gbit/s needs a shift of ${TARGET_SHIFT}, in ms?`,
          ja: `まず予想：1 Gbit/s を使い切るのにシフト ${TARGET_SHIFT} が必要になる最短の往復時間は何 ms？`,
        },
        gapLow: {
          en: `Below ${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms, shift ${TARGET_SHIFT - 1} is still enough: it lets the window reach ${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} bytes, and 1 Gbit/s keeps ${bytesEn(BYTES_PER_MS)} bytes in flight per ms of round trip. The first ${RTT_STEP_MS} ms step beyond is ${SHIFT_TEN_RTT_MS} ms.`,
          ja: `${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms 未満ならシフト ${TARGET_SHIFT - 1} で足ります。ウィンドウは ${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} バイトまで大きくなれ、1 Gbit/s では往復 1 ms あたり ${bytesEn(BYTES_PER_MS)} バイトが送信中になるからです。それを超える最初の ${RTT_STEP_MS} ms 刻みは ${SHIFT_TEN_RTT_MS} ms です。`,
        },
        gapHigh: {
          en: `Shift ${TARGET_SHIFT} becomes necessary where shift ${TARGET_SHIFT - 1} runs out, not where shift ${TARGET_SHIFT} itself runs out (${bytesEn(scaledWindow(TARGET_SHIFT))} bytes, ${(scaledWindow(TARGET_SHIFT) / BYTES_PER_MS).toFixed(1)} ms). Shift ${TARGET_SHIFT - 1} reaches ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} bytes, which 1 Gbit/s outgrows past ${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms; the first ${RTT_STEP_MS} ms step beyond is ${SHIFT_TEN_RTT_MS} ms.`,
          ja: `シフト ${TARGET_SHIFT} が必要になるのは、シフト ${TARGET_SHIFT - 1} が足りなくなるところです。シフト ${TARGET_SHIFT} 自身が足りなくなるところ（${bytesEn(scaledWindow(TARGET_SHIFT))} バイト、${(scaledWindow(TARGET_SHIFT) / BYTES_PER_MS).toFixed(1)} ms）ではありません。シフト ${TARGET_SHIFT - 1} は ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} バイトまでで、1 Gbit/s では ${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms を超えると収まりません。それを超える最初の ${RTT_STEP_MS} ms 刻みは ${SHIFT_TEN_RTT_MS} ms です。`,
        },
        gap: {
          en: `Shift ${TARGET_SHIFT - 1} lets the window reach ${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} bytes. 1 Gbit/s keeps ${bytesEn(BYTES_PER_MS)} bytes in flight per ms of round trip, so it outgrows shift ${TARGET_SHIFT - 1} past ${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms; the first ${RTT_STEP_MS} ms step beyond is ${SHIFT_TEN_RTT_MS} ms.`,
          ja: `シフト ${TARGET_SHIFT - 1} なら、ウィンドウは ${bytesEn(MAX_UNSCALED_WINDOW)} << ${TARGET_SHIFT - 1} = ${bytesEn(scaledWindow(TARGET_SHIFT - 1))} バイトまで大きくなれます。1 Gbit/s では往復 1 ms あたり ${bytesEn(BYTES_PER_MS)} バイトが送信中になるので、${(scaledWindow(TARGET_SHIFT - 1) / BYTES_PER_MS).toFixed(1)} ms を超えるとシフト ${TARGET_SHIFT - 1} に収まりません。それを超える最初の ${RTT_STEP_MS} ms 刻みは ${SHIFT_TEN_RTT_MS} ms です。`,
        },
      },
    },
    {
      id: 'too-many-blocks',
      goal: {
        en: 'Lose segments until one ACK can no longer list every block the receiver holds, losing as few segments as that takes.',
        ja: '受信側が持っているブロックを 1 つの ACK で伝えきれなくなるまでセグメントを失わせてください。失わせるセグメントはできるだけ少なくします。',
      },
      hint: {
        en: 'How many blocks fit in the 40 bytes of options? And how many separate blocks can each lost segment create?',
        ja: 'オプションの 40 バイトに入るブロックはいくつでしょう。また、失われたセグメント 1 つで、離れたブロックはいくつ増やせるでしょう。',
      },
      reached: tooMany,
      why: {
        en: `With segments ${sorted.join(', ')} lost, the ACK says ${ack} and the receiver holds ${allBlocks.length} separate blocks. The SACK option takes 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} bytes for ${BLOCK_LIMIT} blocks; one more would need ${blockBytes + 8}, over the 40 bytes. Every block sits right after a lost segment, so ${BLOCK_LIMIT + 1} blocks need ${BLOCK_LIMIT + 1} losses, none of them next to each other.`,
        ja: `セグメント ${sorted.join('、')} が失われると、ACK は ${ack} で、受信側が持っている離れたブロックは ${allBlocks.length} 個です。SACK オプションは ${BLOCK_LIMIT} ブロックで 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} バイトを使い、もう 1 つ載せると ${blockBytes + 8} バイトになって 40 バイトを超えます。ブロックはどれも失われたセグメントの直後から始まるので、${BLOCK_LIMIT + 1} ブロックには、隣り合わない ${BLOCK_LIMIT + 1} 個の損失が必要です。`,
      },
      // Tolerance 0: losses are counted one by one, and one off is a different
      // number of blocks (the 40 / 8 = 5 slip gives 6 losses).
      estimate: {
        unit: { en: 'lost segments', ja: 'セグメント' },
        value: FEWEST_LOSSES,
        tolerance: 0,
        question: {
          en: 'First, estimate: the fewest lost segments at which one ACK can no longer list every block the receiver holds?',
          ja: 'まず予想：1 つの ACK で受信側のブロックを伝えきれなくなる、いちばん少ない損失は何セグメント？',
        },
        gapLow: {
          en: `The SACK option fits ${BLOCK_LIMIT} blocks: 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} bytes of the 40. So ${BLOCK_LIMIT} losses, making ${BLOCK_LIMIT} blocks, can still all be listed; it takes ${BLOCK_LIMIT + 1} blocks (${blockBytes + 8} bytes), and each block starts right after a lost segment, so ${FEWEST_LOSSES} losses, none of them next to each other.`,
          ja: `SACK オプションには ${BLOCK_LIMIT} ブロックが入ります（40 バイトのうち 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} バイト）。損失が ${BLOCK_LIMIT} 個でブロックが ${BLOCK_LIMIT} 個なら、まだ全部伝えられます。伝えきれなくなるのは ${BLOCK_LIMIT + 1} ブロック（${blockBytes + 8} バイト）からで、ブロックはどれも失われたセグメントの直後から始まるので、隣り合わない ${FEWEST_LOSSES} 個の損失が要ります。`,
        },
        gapHigh: {
          en: `The 40 option bytes are not all blocks: SACK spends 2 bytes on its kind and length, then 8 per block, so 40 ÷ 8 = 5 blocks do not fit — 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} does, and ${BLOCK_LIMIT + 1} blocks (${blockBytes + 8}) do not. Each block starts right after a lost segment, so ${BLOCK_LIMIT + 1} blocks take ${FEWEST_LOSSES} losses, none of them next to each other.`,
          ja: `オプションの 40 バイトがすべてブロックに使えるわけではありません。SACK は種類と長さに 2 バイト、1 ブロックに 8 バイトを使うので、40 ÷ 8 = 5 ブロックは入りません。2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} バイトは入りますが、${BLOCK_LIMIT + 1} ブロック（${blockBytes + 8} バイト）は入りません。ブロックはどれも失われたセグメントの直後から始まるので、${BLOCK_LIMIT + 1} ブロックには隣り合わない ${FEWEST_LOSSES} 個の損失が要ります。`,
        },
        gap: {
          en: `The 40 option bytes are not all blocks: SACK spends 2 bytes on its kind and length, then 8 per block, so 2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} fits and ${BLOCK_LIMIT + 1} blocks (${blockBytes + 8}) do not. Each block starts right after a lost segment, so ${BLOCK_LIMIT + 1} blocks take ${FEWEST_LOSSES} losses, none of them next to each other.`,
          ja: `オプションの 40 バイトがすべてブロックに使えるわけではありません。SACK は種類と長さに 2 バイト、1 ブロックに 8 バイトを使うので、2 + 8 × ${BLOCK_LIMIT} = ${blockBytes} バイトは入りますが、${BLOCK_LIMIT + 1} ブロック（${blockBytes + 8} バイト）は入りません。ブロックはどれも失われたセグメントの直後から始まるので、${BLOCK_LIMIT + 1} ブロックには隣り合わない ${FEWEST_LOSSES} 個の損失が要ります。`,
        },
      },
    },
  ];
}
