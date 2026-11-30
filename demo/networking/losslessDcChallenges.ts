/**
 * The lossless data-centre lesson's challenges (REQ-449): goals reached with
 * the headroom card's cable and headroom sliders. Every `reached` and every
 * number in `why` comes from the PFC simulation in losslessDc.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  DEFAULT_CONFIG,
  headroomFrames,
  oneWayTicks,
  simulate,
  type IncastOutcome,
} from './losslessDc';

/** The sliders' ranges, shared with the lesson page. */
export const CABLE_RANGE = { min: 24, max: 192, step: 24 } as const;
export const HEADROOM_RANGE = { min: 0, max: 18 } as const;

export interface HeadroomSetting {
  readonly cable: number;
  readonly headroom: number;
}

const LONG_CABLE = CABLE_RANGE.max;
const MID_CABLE = DEFAULT_CONFIG.cableMetres;

const run = (cable: number, headroom: number): IncastOutcome =>
  simulate('pfc', { ...DEFAULT_CONFIG, cableMetres: cable, headroomFrames: headroom });

/** XOFF level for this headroom: the buffer minus every incast port's reserve. */
const xoffOf = (headroom: number) =>
  Math.max(0, DEFAULT_CONFIG.bufferFrames - DEFAULT_CONFIG.senders * headroom);

/** Drop-free V turns at 96 m, best over every headroom the slider offers. */
const BEST_INNOCENT = (() => {
  let best = -1;
  for (let h = HEADROOM_RANGE.min; h <= HEADROOM_RANGE.max; h += 1) {
    const outcome = run(MID_CABLE, h);
    if (outcome.drops === 0) best = Math.max(best, outcome.innocentSent);
  }
  return best;
})();

/** Whether each challenge is reached at a setting, by the simulation. */
const REACHES = {
  // 1. At 192 m, the smallest headroom that drops nothing.
  'smallest-headroom': ({ cable, headroom }: HeadroomSetting) =>
    cable === LONG_CABLE &&
    headroom > HEADROOM_RANGE.min &&
    run(cable, headroom).drops === 0 &&
    run(cable, headroom - 1).drops > 0,
  // 2. At 96 m, no drop and the most of V's turns over every headroom the slider offers.
  'kindest-to-v': ({ cable, headroom }: HeadroomSetting) => {
    const now = run(cable, headroom);
    return cable === MID_CABLE && now.drops === 0 && now.innocentSent === BEST_INNOCENT;
  },
  // 3. With the default headroom, the longest cable that drops nothing.
  'longest-cable': ({ cable, headroom }: HeadroomSetting) =>
    headroom === DEFAULT_CONFIG.headroomFrames &&
    cable < CABLE_RANGE.max &&
    run(cable, headroom).drops === 0 &&
    run(cable + CABLE_RANGE.step, headroom).drops > 0,
} as const;

const range = (min: number, max: number, step = 1) =>
  Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
const answer = (found: number | undefined) => {
  if (found === undefined) throw new Error('the slider cannot reach this challenge');
  return found;
};
/** Each challenge's answer, searched over the slider with the simulation. */
const SMALLEST_HEADROOM = answer(
  range(HEADROOM_RANGE.min, HEADROOM_RANGE.max).find((headroom) =>
    REACHES['smallest-headroom']({ cable: LONG_CABLE, headroom }),
  ),
);
const KINDEST_HEADROOM = answer(
  range(HEADROOM_RANGE.min, HEADROOM_RANGE.max).find((headroom) =>
    REACHES['kindest-to-v']({ cable: MID_CABLE, headroom }),
  ),
);
const LONGEST_CABLE = answer(
  range(CABLE_RANGE.min, CABLE_RANGE.max, CABLE_RANGE.step).find((cable) =>
    REACHES['longest-cable']({ cable, headroom: DEFAULT_CONFIG.headroomFrames }),
  ),
);
/** The longest cable the one-port formula says the default headroom protects. */
const ONE_PORT_LONGEST = Math.max(
  ...range(CABLE_RANGE.min, CABLE_RANGE.max, CABLE_RANGE.step).filter(
    (cable) => headroomFrames(cable) <= DEFAULT_CONFIG.headroomFrames,
  ),
);

/** One slider step: the sliders cannot tell a learner's reasoning apart more finely. */
const FRAME_TOLERANCE = 1;
const frames = { en: 'frames', ja: 'フレーム' } as const;
/** Two slider steps below an answer: past the tolerance, and what the simulation drops there. */
const SHORT_AT_LONG = SMALLEST_HEADROOM - 2 * FRAME_TOLERANCE;
const SHORT_AT_MID = KINDEST_HEADROOM - 2 * FRAME_TOLERANCE;
const dropsAt = (cable: number, headroom: number) => run(cable, headroom).drops;
const LONGER_CABLES = [LONGEST_CABLE + CABLE_RANGE.step, LONGEST_CABLE + 2 * CABLE_RANGE.step];

export function losslessDcChallenges(setting: HeadroomSetting): Challenge[] {
  const { cable, headroom } = setting;
  const now = run(cable, headroom);
  const less = headroom > HEADROOM_RANGE.min ? run(cable, headroom - 1) : null;
  const more = headroom < HEADROOM_RANGE.max ? run(cable, headroom + 1) : null;
  const longer = cable < CABLE_RANGE.max ? run(cable + CABLE_RANGE.step, headroom) : null;
  const smallestAtLong = REACHES['smallest-headroom'](setting);
  const kindestToV = REACHES['kindest-to-v'](setting);
  const longestProtected = REACHES['longest-cable'](setting);

  return [
    {
      id: 'smallest-headroom',
      goal: {
        en: `With a ${LONG_CABLE} m cable, find the smallest headroom per port that loses no frame.`,
        ja: `${LONG_CABLE} m のケーブルで、フレームを 1 つも失わない最小のポートごとのヘッドルームを見つけてください。`,
      },
      hint: {
        en: 'After the switch sends PAUSE, what is still on its way to the switch, and how does that grow with the cable?',
        ja: 'スイッチが PAUSE を送ったあとも、まだスイッチへ向かっているものは何でしょう。ケーブルが長いとそれはどう変わりますか。',
      },
      reached: smallestAtLong,
      why: {
        en: `At ${cable} m the frames still on the cable after a PAUSE fit in ${headroom} frames per port, and none is dropped; with ${headroom - 1} frames, ${less?.drops ?? 0} are dropped. The one-port estimate asks for ${headroomFrames(cable)}; this switch needed only ${headroom}, because the ${DEFAULT_CONFIG.senders} ports’ headroom is pooled in one shared buffer and E1 keeps sending one frame per frame time while they are paused.`,
        ja: `${cable} m では、PAUSE のあとケーブル上に残るフレームがポートごと ${headroom} フレームに収まり、ドロップは 0 です。${headroom - 1} フレームでは ${less?.drops ?? 0} フレームが捨てられます。1 ポート単独の見積もりは ${headroomFrames(cable)} フレームですが、このスイッチで要ったのは ${headroom} フレームだけでした。${DEFAULT_CONFIG.senders} ポート分のヘッドルームが共有バッファにまとまり、PAUSE 中も E1 が 1 フレーム時間に 1 フレームずつ送り出すからです。`,
      },
      estimate: {
        unit: frames,
        value: SMALLEST_HEADROOM,
        tolerance: FRAME_TOLERANCE,
        question: {
          en: `First, estimate: with a ${LONG_CABLE} m cable, what is the smallest headroom per port, in frames, that loses no frame?`,
          ja: `まず予想：${LONG_CABLE} m のケーブルで、フレームを 1 つも失わない最小のポートごとのヘッドルームは何フレーム？`,
        },
        // Too low: what is still on the cable after a PAUSE no longer fits.
        gapLow: {
          en: `With ${SHORT_AT_LONG} frames per port, ${dropsAt(LONG_CABLE, SHORT_AT_LONG)} frames are dropped at ${LONG_CABLE} m: a PAUSE needs ${oneWayTicks(LONG_CABLE)} frame times to reach the senders, and everything they sent meanwhile is still on the cable. ${SMALLEST_HEADROOM} frames per port is the least that holds it.`,
          ja: `ポートごと ${SHORT_AT_LONG} フレームでは、${LONG_CABLE} m で ${dropsAt(LONG_CABLE, SHORT_AT_LONG)} フレームが捨てられます。PAUSE が送り手に届くまで ${oneWayTicks(LONG_CABLE)} フレーム時間かかり、その間に送られたフレームはまだケーブルの上にあるからです。それを受け止められる最小が、ポートごと ${SMALLEST_HEADROOM} フレームです。`,
        },
        // Too high: the one-port formula, which ignores the shared, draining buffer.
        gapHigh: {
          en: `The one-port formula gives ${headroomFrames(LONG_CABLE)} frames at ${LONG_CABLE} m, but it reserves for each port as if it had the buffer to itself. Here the ${DEFAULT_CONFIG.senders} ports’ headroom is one shared buffer, and E1 keeps draining it one frame per frame time while the senders are paused, so ${SMALLEST_HEADROOM} frames per port lose nothing.`,
          ja: `1 ポートの式では ${LONG_CABLE} m で ${headroomFrames(LONG_CABLE)} フレームですが、これは各ポートがバッファを独り占めする前提です。ここでは ${DEFAULT_CONFIG.senders} ポート分のヘッドルームが 1 つの共有バッファにまとまり、送信側が止まっている間も E1 が 1 フレーム時間に 1 フレームずつ吐き出すので、ポートごと ${SMALLEST_HEADROOM} フレームで 1 つも失いません。`,
        },
        gap: {
          en: `The one-port formula gives ${headroomFrames(LONG_CABLE)} frames at ${LONG_CABLE} m, but it reserves for each port as if it had the buffer to itself. Here the ${DEFAULT_CONFIG.senders} ports’ headroom is one shared buffer, and E1 keeps draining it one frame per frame time while the senders are paused, so ${SMALLEST_HEADROOM} frames per port lose nothing.`,
          ja: `1 ポートの式では ${LONG_CABLE} m で ${headroomFrames(LONG_CABLE)} フレームですが、これは各ポートがバッファを独り占めする前提です。ここでは ${DEFAULT_CONFIG.senders} ポート分のヘッドルームが 1 つの共有バッファにまとまり、送信側が止まっている間も E1 が 1 フレーム時間に 1 フレームずつ吐き出すので、ポートごと ${SMALLEST_HEADROOM} フレームで 1 つも失いません。`,
        },
      },
    },
    {
      id: 'kindest-to-v',
      goal: {
        en: `With the ${MID_CABLE} m cable, lose no frame and let V through on as many of its turns as you can.`,
        ja: `${MID_CABLE} m のケーブルのまま、フレームを 1 つも失わずに、V ができるだけ多く送れるようにしてください。`,
      },
      hint: {
        en: 'Headroom comes out of the same buffer. What does more of it do to the level at which the switch starts pausing?',
        ja: 'ヘッドルームは同じバッファから取られます。増やすと、スイッチが PAUSE を始める水位はどうなるでしょう。',
      },
      reached: kindestToV,
      why: {
        en: `${headroom} frames per port puts XOFF at ${xoffOf(headroom)} of ${DEFAULT_CONFIG.bufferFrames} frames, so the switch pauses as late as it safely can: no drop, and V got ${now.innocentSent} of its ${now.innocentMax} turns${more ? ` (${more.innocentSent} with ${headroom + 1} frames)` : ''}${less ? `; with ${headroom - 1} frames, ${less.drops} frames are dropped` : ''}.`,
        ja: `ポートごと ${headroom} フレームなら XOFF は ${DEFAULT_CONFIG.bufferFrames} フレーム中 ${xoffOf(headroom)} で、安全な範囲でいちばん遅く PAUSE します。ドロップはなく、V は ${now.innocentMax} 回のうち ${now.innocentSent} 回送れました${more ? `（${headroom + 1} フレームでは ${more.innocentSent} 回）` : ''}${less ? `。${headroom - 1} フレームにすると ${less.drops} フレームが捨てられます` : ''}。`,
      },
      estimate: {
        unit: frames,
        value: KINDEST_HEADROOM,
        tolerance: FRAME_TOLERANCE,
        question: {
          en: 'First, estimate: how many frames of headroom per port?',
          ja: 'まず予想：ポートごとのヘッドルームは何フレーム？',
        },
        // Too low: below the smallest safe headroom, frames are lost.
        gapLow: {
          en: `With ${SHORT_AT_MID} frames per port, ${dropsAt(MID_CABLE, SHORT_AT_MID)} frames are dropped at ${MID_CABLE} m: the kindest setting must still lose nothing, so it is the smallest headroom that drops none, ${KINDEST_HEADROOM} frames (XOFF ${xoffOf(KINDEST_HEADROOM)}).`,
          ja: `ポートごと ${SHORT_AT_MID} フレームでは、${MID_CABLE} m で ${dropsAt(MID_CABLE, SHORT_AT_MID)} フレームが捨てられます。いちばんよい設定も 1 つも失ってはいけないので、答えはドロップ 0 になる最小のヘッドルーム、${KINDEST_HEADROOM} フレーム（XOFF ${xoffOf(KINDEST_HEADROOM)}）です。`,
        },
        // Too high: more headroom lowers XOFF and pauses V more.
        gapHigh: {
          en: `Each frame of headroom per port takes ${DEFAULT_CONFIG.senders} frames (one for each port) out of the ${DEFAULT_CONFIG.bufferFrames}-frame buffer and lowers XOFF, so the switch pauses earlier and V waits more. The kindest setting is the smallest headroom that still loses nothing: ${KINDEST_HEADROOM} frames (XOFF ${xoffOf(KINDEST_HEADROOM)}), below the one-port formula’s ${headroomFrames(MID_CABLE)}.`,
          ja: `ヘッドルームを 1 フレーム増やすごとに、${DEFAULT_CONFIG.bufferFrames} フレームのバッファから ${DEFAULT_CONFIG.senders} フレームずつ取られて XOFF が下がり、スイッチが早く PAUSE するので V が待たされます。いちばんよいのは、まだ 1 つも失わない最小のヘッドルームで ${KINDEST_HEADROOM} フレーム（XOFF ${xoffOf(KINDEST_HEADROOM)}）です。1 ポートの式の ${headroomFrames(MID_CABLE)} フレームより少なくて済みます。`,
        },
        gap: {
          en: `Each frame of headroom per port takes ${DEFAULT_CONFIG.senders} frames (one for each port) out of the ${DEFAULT_CONFIG.bufferFrames}-frame buffer and lowers XOFF, so the switch pauses earlier and V waits more. The kindest setting is the smallest headroom that still loses nothing: ${KINDEST_HEADROOM} frames (XOFF ${xoffOf(KINDEST_HEADROOM)}), below the one-port formula’s ${headroomFrames(MID_CABLE)}, because the shared buffer drains while the senders are paused.`,
          ja: `ヘッドルームを 1 フレーム増やすごとに、${DEFAULT_CONFIG.bufferFrames} フレームのバッファから ${DEFAULT_CONFIG.senders} フレームずつ取られて XOFF が下がり、スイッチが早く PAUSE するので V が待たされます。いちばんよいのは、まだ 1 つも失わない最小のヘッドルームで ${KINDEST_HEADROOM} フレーム（XOFF ${xoffOf(KINDEST_HEADROOM)}）です。送信側が止まっている間も共有バッファが減っていくので、1 ポートの式の ${headroomFrames(MID_CABLE)} フレームより少なくて済みます。`,
        },
      },
    },
    {
      id: 'longest-cable',
      goal: {
        en: `Keep the headroom at ${DEFAULT_CONFIG.headroomFrames} frames and find the longest cable it still protects (no frame lost).`,
        ja: `ヘッドルームを ${DEFAULT_CONFIG.headroomFrames} フレームのまま、まだフレームを失わない最長のケーブルを見つけてください。`,
      },
      hint: {
        en: 'Each step of cable adds frames in flight, both while the PAUSE travels out and while the last frames travel back.',
        ja: 'ケーブルが長くなるほど、PAUSE が届くまでの間と、最後のフレームが戻ってくるまでの間に線路上にあるフレームが増えます。',
      },
      reached: longestProtected,
      why: {
        en: `At ${cable} m, ${headroom} frames of headroom hold what is on the cable: 0 dropped. At ${cable + CABLE_RANGE.step} m, ${longer?.drops ?? 0} frames are dropped.`,
        ja: `${cable} m では ${headroom} フレームのヘッドルームにケーブル上のフレームが収まり、ドロップは 0 です。${cable + CABLE_RANGE.step} m にすると ${longer?.drops ?? 0} フレームが捨てられます。`,
      },
      estimate: {
        unit: { en: 'm', ja: 'm' },
        value: LONGEST_CABLE,
        // One slider step of cable.
        tolerance: CABLE_RANGE.step,
        question: {
          en: `First, estimate: keeping ${DEFAULT_CONFIG.headroomFrames} frames of headroom, what is the longest cable, in m, that loses no frame?`,
          ja: `まず予想：ヘッドルーム ${DEFAULT_CONFIG.headroomFrames} フレームのまま、フレームを 1 つも失わない最長のケーブルは何 m？`,
        },
        // Too low: the one-port formula, which ignores the shared, draining buffer.
        gapLow: {
          en: `The one-port formula says ${DEFAULT_CONFIG.headroomFrames} frames cover ${ONE_PORT_LONGEST} m, but the ${DEFAULT_CONFIG.senders} ports’ headroom is pooled in one shared buffer that E1 keeps draining during PAUSE, so the same ${DEFAULT_CONFIG.headroomFrames} frames protect up to ${LONGEST_CABLE} m.`,
          ja: `1 ポートの式では ${DEFAULT_CONFIG.headroomFrames} フレームで守れるのは ${ONE_PORT_LONGEST} m までですが、${DEFAULT_CONFIG.senders} ポート分のヘッドルームは 1 つの共有バッファにまとまり、PAUSE 中も E1 がそこから吐き出し続けます。そのため同じ ${DEFAULT_CONFIG.headroomFrames} フレームで ${LONGEST_CABLE} m まで守れます。`,
        },
        // Too high: the pooled buffer helps, but not without limit.
        gapHigh: {
          en: `The shared buffer stretches the headroom, but not without limit: at ${LONGER_CABLES[0]} m, ${dropsAt(LONGER_CABLES[0]!, DEFAULT_CONFIG.headroomFrames)} frames are already dropped, and at ${LONGER_CABLES[1]} m, ${dropsAt(LONGER_CABLES[1]!, DEFAULT_CONFIG.headroomFrames)}. Every ${CABLE_RANGE.step} m adds a frame time each way, so more frames are on the cable when the PAUSE arrives; ${LONGEST_CABLE} m is the last length that loses nothing.`,
          ja: `共有バッファでヘッドルームは伸びますが、限りがあります。${LONGER_CABLES[0]} m ではもう ${dropsAt(LONGER_CABLES[0]!, DEFAULT_CONFIG.headroomFrames)} フレーム、${LONGER_CABLES[1]} m では ${dropsAt(LONGER_CABLES[1]!, DEFAULT_CONFIG.headroomFrames)} フレームが捨てられます。${CABLE_RANGE.step} m 伸びるごとに片道 1 フレーム時間増え、PAUSE が届くときケーブル上のフレームが増えるからです。1 つも失わない最長は ${LONGEST_CABLE} m です。`,
        },
        gap: {
          en: `The one-port formula says ${DEFAULT_CONFIG.headroomFrames} frames cover ${ONE_PORT_LONGEST} m, but the ${DEFAULT_CONFIG.senders} ports’ headroom is pooled in one shared buffer that E1 keeps draining during PAUSE, so the same ${DEFAULT_CONFIG.headroomFrames} frames protect up to ${LONGEST_CABLE} m; at ${LONGEST_CABLE + CABLE_RANGE.step} m frames are lost.`,
          ja: `1 ポートの式では ${DEFAULT_CONFIG.headroomFrames} フレームで守れるのは ${ONE_PORT_LONGEST} m までですが、${DEFAULT_CONFIG.senders} ポート分のヘッドルームは 1 つの共有バッファにまとまり、PAUSE 中も E1 がそこから吐き出し続けます。そのため同じ ${DEFAULT_CONFIG.headroomFrames} フレームで ${LONGEST_CABLE} m まで守れ、${LONGEST_CABLE + CABLE_RANGE.step} m でフレームが失われます。`,
        },
      },
    },
  ];
}
