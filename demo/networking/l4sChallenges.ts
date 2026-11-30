/**
 * The L4S lesson's challenges (REQ-449): goals reached with the shown sender
 * and its buffer. Every `reached` and every number in `why` comes from the
 * bottleneck model in l4s.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import { BASE_RTT_MS, CAPACITY, INCREASE, MARK_THRESHOLD, simulate, type L4sScenario } from './l4s';

/**
 * The buffer slider, packets. It starts at 0 (no buffer) so that the L4S
 * sender's smallest lossless buffer, 10 packets, has a smaller one to compare.
 */
export const BUFFER_RANGE = { min: 0, max: 200, step: 10 } as const;
/** The line use the first challenge asks of a classic sender, %. */
const FULL_PCT = 99;
/** The worst delay the third challenge allows a classic sender, ms. */
const DELAY_LIMIT_MS = 10;

/** The buffers on the slider, smallest first. */
const BUFFERS: readonly number[] = Array.from(
  { length: (BUFFER_RANGE.max - BUFFER_RANGE.min) / BUFFER_RANGE.step + 1 },
  (_, i) => BUFFER_RANGE.min + i * BUFFER_RANGE.step,
);
/** The rounds after the start, as the model's outcome counts them. */
const steady = (scenario: L4sScenario, buffer: number) =>
  simulate(scenario, buffer).rounds.slice(20);

// The values each challenge's goal asks for, found by the model across the slider.
const FULL_BUFFER = BUFFERS.find((b) => simulate('classic-deep', b).utilisationPct >= FULL_PCT)!;
const LOSSLESS_BUFFER = BUFFERS.find((b) => simulate('l4s', b).drops === 0)!;
const SHORT_BUFFER = [...BUFFERS]
  .reverse()
  .find((b) => simulate('classic-deep', b).maxDelayMs <= DELAY_LIMIT_MS)!;
const losslessQueue = Math.max(...steady('l4s', LOSSLESS_BUFFER).map((r) => r.queue));
const peak = (buffer: number) => Math.max(...steady('classic-deep', buffer).map((r) => r.window));
const pct = (buffer: number) => simulate('classic-deep', buffer).utilisationPct;
const fullPeak = peak(FULL_BUFFER);
const worst = (buffer: number) => simulate('classic-deep', buffer).maxDelayMs;
/**
 * A classic estimate is close within one slider step: the slider cannot show finer.
 * The L4S answer is exact (one packet less already drops), so its estimate is close
 * only within less than one round's growth: the threshold alone is not enough.
 */
const LOSSLESS_TOLERANCE = 2;
const PACKETS = { en: 'packets', ja: 'パケット' } as const;

export interface L4sState {
  readonly scenario: L4sScenario;
  readonly bufferPackets: number;
}

export function l4sChallenges({ scenario, bufferPackets }: L4sState): Challenge[] {
  const classic = scenario !== 'l4s';
  const mine = simulate(scenario, bufferPackets);
  const smaller = bufferPackets - BUFFER_RANGE.step;
  const below = smaller >= BUFFER_RANGE.min ? simulate(scenario, smaller) : null;
  const larger = bufferPackets + BUFFER_RANGE.step;
  const above = larger <= BUFFER_RANGE.max ? simulate(scenario, larger) : null;
  const l4s = simulate('l4s');

  // 1. The smallest classic buffer that keeps the line 99 % used.
  const smallestFull =
    classic && mine.utilisationPct >= FULL_PCT && below !== null && below.utilisationPct < FULL_PCT;

  // 2. The smallest buffer an L4S sender needs to lose nothing.
  const smallestLossless = !classic && mine.drops === 0 && below !== null && below.drops > 0;

  // 3. The largest classic buffer whose worst delay stays within 10 ms.
  const largestShort =
    classic &&
    mine.maxDelayMs <= DELAY_LIMIT_MS &&
    above !== null &&
    above.maxDelayMs > DELAY_LIMIT_MS;

  return [
    {
      id: 'classic-full',
      goal: {
        en: `With a classic TCP sender, find the smallest buffer, in steps of ${BUFFER_RANGE.step} packets, that keeps the line at least ${FULL_PCT} % used.`,
        ja: `従来の TCP の送り手で、回線の使用率を ${FULL_PCT} % 以上に保てる最小のバッファを ${BUFFER_RANGE.step} パケット単位で見つけてください。`,
      },
      hint: {
        en: 'After a drop the window halves. What must still be waiting in the buffer so the line does not go idle while the window grows back?',
        ja: 'パケットが捨てられると、送る量は半分になります。送る量が戻るまで回線を空けないためには、バッファに何が残っていればよいでしょう。',
      },
      reached: smallestFull,
      why: {
        en: `With ${bufferPackets} packets of buffer the line is ${mine.utilisationPct} % used, and the queue adds up to ${mine.maxDelayMs} ms of delay. Before the drop the window reaches about ${CAPACITY} + ${bufferPackets} packets, so half of it is close to the line rate and the line is idle only briefly. With ${smaller} it is ${below?.utilisationPct} %. A buffer of one round trip’s worth (${CAPACITY} packets) keeps the halved window at the line rate, at up to ${worst(CAPACITY)} ms of delay.`,
        ja: `バッファが ${bufferPackets} パケットなら、使用率は ${mine.utilisationPct} % で、待ち行列による遅延は最大 ${mine.maxDelayMs} ms です。捨てられる前にウィンドウは約 ${CAPACITY} + ${bufferPackets} パケットまで育つので、半分にしても回線はほとんど空きません。${smaller} パケットでは ${below?.utilisationPct} % です。1 往復分（${CAPACITY} パケット）のバッファがあれば、半分にしたウィンドウでもちょうど回線を埋められますが、遅延は最大 ${worst(CAPACITY)} ms になります。`,
      },
      estimate: {
        unit: PACKETS,
        value: FULL_BUFFER,
        // One slider step: the buffer moves in 10-packet steps.
        tolerance: BUFFER_RANGE.step,
        question: {
          en: `How many packets of buffer does a classic sender need to keep the line at least ${FULL_PCT} % used?`,
          ja: `従来の送り手が回線の使用率を ${FULL_PCT} % 以上に保つには、バッファは何パケット必要でしょう？`,
        },
        gapLow: {
          en: `A smaller buffer cannot cover the halving. Before each drop the window peaks at about ${CAPACITY} + the buffer: with ${FULL_BUFFER - BUFFER_RANGE.step} packets it peaks at ${peak(FULL_BUFFER - BUFFER_RANGE.step)} and halves to ${Math.floor(peak(FULL_BUFFER - BUFFER_RANGE.step) / 2)}, ${CAPACITY - Math.floor(peak(FULL_BUFFER - BUFFER_RANGE.step) / 2)} short of the line, and grows back only ${INCREASE} packets a round, so the line is ${pct(FULL_BUFFER - BUFFER_RANGE.step)} % used. With ${FULL_BUFFER} packets it halves to ${Math.floor(fullPeak / 2)}: ${pct(FULL_BUFFER)} %.`,
          ja: `それより小さいバッファでは、半分にした分を埋められません。捨てられる前のウィンドウは約 ${CAPACITY} + バッファです。${FULL_BUFFER - BUFFER_RANGE.step} パケットでは ${peak(FULL_BUFFER - BUFFER_RANGE.step)} まで育って ${Math.floor(peak(FULL_BUFFER - BUFFER_RANGE.step) / 2)} に半減し、回線に ${CAPACITY - Math.floor(peak(FULL_BUFFER - BUFFER_RANGE.step) / 2)} 足りず、1 往復に ${INCREASE} パケットずつしか戻らないので、使用率は ${pct(FULL_BUFFER - BUFFER_RANGE.step)} % です。${FULL_BUFFER} パケットなら ${Math.floor(fullPeak / 2)} に半減するだけで ${pct(FULL_BUFFER)} % です。`,
        },
        gapHigh: {
          en: `One round trip’s worth of buffer (${CAPACITY} packets) is what keeps the line fully used; ${FULL_PCT} % allows a short dip. With ${FULL_BUFFER} packets the window peaks at ${fullPeak} and halves to ${Math.floor(fullPeak / 2)}, just short of the line’s ${CAPACITY}, and grows back ${INCREASE} packets a round, so the line is short only for a couple of rounds: ${pct(FULL_BUFFER)} %. With ${FULL_BUFFER - BUFFER_RANGE.step} it is ${pct(FULL_BUFFER - BUFFER_RANGE.step)} %.`,
          ja: `回線を使い切り続けられるのは 1 往復分（${CAPACITY} パケット）のバッファですが、${FULL_PCT} % なら少しの落ち込みは許されます。${FULL_BUFFER} パケットでは、ウィンドウは ${fullPeak} まで育ってから ${Math.floor(fullPeak / 2)} に半減し、回線の ${CAPACITY} をわずかに下回るだけで、1 往復に ${INCREASE} パケットずつ戻ります。回線が足りないのは数往復だけなので ${pct(FULL_BUFFER)} % です。${FULL_BUFFER - BUFFER_RANGE.step} パケットでは ${pct(FULL_BUFFER - BUFFER_RANGE.step)} % です。`,
        },
        gap: {
          en: `One round trip’s worth of buffer (${CAPACITY} packets) is what keeps the line fully used; ${FULL_PCT} % allows a short dip. With ${FULL_BUFFER} packets the window peaks at ${fullPeak} and halves to ${Math.floor(fullPeak / 2)}, just short of the line’s ${CAPACITY}, and grows back ${INCREASE} packets a round, so the line is short only for a couple of rounds: ${pct(FULL_BUFFER)} %. With ${FULL_BUFFER - BUFFER_RANGE.step} it is ${pct(FULL_BUFFER - BUFFER_RANGE.step)} %.`,
          ja: `回線を使い切り続けられるのは 1 往復分（${CAPACITY} パケット）のバッファですが、${FULL_PCT} % なら少しの落ち込みは許されます。${FULL_BUFFER} パケットでは、ウィンドウは ${fullPeak} まで育ってから ${Math.floor(fullPeak / 2)} に半減し、回線の ${CAPACITY} をわずかに下回るだけで、1 往復に ${INCREASE} パケットずつ戻ります。回線が足りないのは数往復だけなので ${pct(FULL_BUFFER)} % です。${FULL_BUFFER - BUFFER_RANGE.step} パケットでは ${pct(FULL_BUFFER - BUFFER_RANGE.step)} % です。`,
        },
      },
    },
    {
      id: 'l4s-lossless',
      goal: {
        en: `With the L4S sender, find the smallest buffer, in steps of ${BUFFER_RANGE.step} packets, that drops no packet.`,
        ja: `L4S の送り手で、パケットを 1 つも捨てない最小のバッファを ${BUFFER_RANGE.step} パケット単位で見つけてください。`,
      },
      hint: {
        en: 'The L4S sender backs off as soon as the queue passes the marking threshold. How long does its queue get, then?',
        ja: 'L4S の送り手は、待ち行列がマークのしきい値を超えるとすぐに減らします。では、待ち行列はどこまで伸びるでしょう。',
      },
      reached: smallestLossless,
      why: {
        en: `The marks hold the L4S queue near the threshold: at most ${mine.maxDelayMs} ms, so ${bufferPackets} packets of buffer is never overflowed and the line stays ${mine.utilisationPct} % used. With ${smaller} packets the queue does not fit and it overflows (${below?.drops} packets dropped); an L4S sender must treat a drop like a classic one (RFC 9331), so each drop halves its window and the line falls to ${below?.utilisationPct} %.`,
        ja: `マークによって L4S の待ち行列はしきい値の近くに保たれ、遅延は最大 ${mine.maxDelayMs} ms です。そのため ${bufferPackets} パケットのバッファは一度もあふれず、使用率は ${mine.utilisationPct} % のままです。${smaller} パケットでは待ち行列が収まらずにあふれます（捨てられるのは ${below?.drops} パケット）。L4S の送り手もパケットが捨てられたら従来の TCP と同じく反応する決まり（RFC 9331）なので、そのたびにウィンドウを半分にし、使用率は ${below?.utilisationPct} % に落ちます。`,
      },
      estimate: {
        unit: PACKETS,
        value: LOSSLESS_BUFFER,
        tolerance: LOSSLESS_TOLERANCE,
        question: {
          en: 'How many packets of buffer does the L4S sender need to drop nothing?',
          ja: 'L4S の送り手がパケットを 1 つも捨てないには、バッファは何パケット必要でしょう？',
        },
        gapHigh: {
          en: `The marks keep the L4S queue short whatever the buffer: it never passes ${losslessQueue} packets, so a buffer larger than ${LOSSLESS_BUFFER} packets is never used. A deep buffer is what a classic sender needs, not L4S.`,
          ja: `マークのおかげで、L4S の待ち行列はバッファの大きさにかかわらず短いままです。待ち行列は ${losslessQueue} パケットを超えません。そのため ${LOSSLESS_BUFFER} パケットより大きいバッファは使われません。深いバッファが必要なのは従来の送り手で、L4S ではありません。`,
        },
        gap: {
          en: `The marks start above the ${MARK_THRESHOLD}-packet threshold, but they reach the sender a round trip late: in the round the queue passes ${MARK_THRESHOLD}, the window has already grown another ${INCREASE} packets. So the queue peaks at ${MARK_THRESHOLD} + ${INCREASE} = ${losslessQueue} packets in the model, and a buffer even one packet smaller drops: ${LOSSLESS_BUFFER} packets is the smallest that holds it.`,
          ja: `マークは ${MARK_THRESHOLD} パケットのしきい値を超えると始まりますが、送り手に届くのは 1 往復あとです。待ち行列が ${MARK_THRESHOLD} を超える往復のうちに、ウィンドウはもう ${INCREASE} パケット増えています。そのため待ち行列はモデルでは ${MARK_THRESHOLD} + ${INCREASE} = ${losslessQueue} パケットまで伸び、それより 1 パケットでも小さいバッファではあふれます。収まる最小のバッファは ${LOSSLESS_BUFFER} パケットです。`,
        },
        gapLow: {
          en: `The marks start above the ${MARK_THRESHOLD}-packet threshold, but they reach the sender a round trip late: in the round the queue passes ${MARK_THRESHOLD}, the window has already grown another ${INCREASE} packets. So the queue peaks at ${MARK_THRESHOLD} + ${INCREASE} = ${losslessQueue} packets in the model, and a buffer even one packet smaller drops: ${LOSSLESS_BUFFER} packets is the smallest that holds it.`,
          ja: `マークは ${MARK_THRESHOLD} パケットのしきい値を超えると始まりますが、送り手に届くのは 1 往復あとです。待ち行列が ${MARK_THRESHOLD} を超える往復のうちに、ウィンドウはもう ${INCREASE} パケット増えています。そのため待ち行列はモデルでは ${MARK_THRESHOLD} + ${INCREASE} = ${losslessQueue} パケットまで伸び、それより 1 パケットでも小さいバッファではあふれます。収まる最小のバッファは ${LOSSLESS_BUFFER} パケットです。`,
        },
      },
    },
    {
      id: 'classic-short',
      goal: {
        en: `With a classic TCP sender, find the largest buffer, in steps of ${BUFFER_RANGE.step} packets, whose worst delay stays at ${DELAY_LIMIT_MS} ms or less. How much of the line is used then?`,
        ja: `従来の TCP の送り手で、最大の遅延が ${DELAY_LIMIT_MS} ms 以下に収まる最大のバッファを ${BUFFER_RANGE.step} パケット単位で見つけてください。そのとき回線はどれだけ使われるでしょう。`,
      },
      hint: {
        en: `A full buffer of ${CAPACITY} packets adds one ${BASE_RTT_MS} ms round trip of delay.`,
        ja: `${CAPACITY} パケットでいっぱいのバッファは、遅延を 1 往復分（${BASE_RTT_MS} ms）増やします。`,
      },
      reached: largestShort,
      why: {
        en: `${bufferPackets} packets keeps the worst delay at ${mine.maxDelayMs} ms (${larger} packets reaches ${above?.maxDelayMs} ms), but after each halving the short queue runs dry and the line is only ${mine.utilisationPct} % used, while L4S uses ${l4s.utilisationPct} % with a worst delay of ${l4s.maxDelayMs} ms.`,
        ja: `${bufferPackets} パケットなら最大の遅延は ${mine.maxDelayMs} ms です（${larger} パケットでは ${above?.maxDelayMs} ms）。しかし半分に減らすたびに短い待ち行列が空になり、使用率は ${mine.utilisationPct} % にとどまります。L4S なら使用率 ${l4s.utilisationPct} %、最大の遅延 ${l4s.maxDelayMs} ms です。`,
      },
      estimate: {
        unit: PACKETS,
        value: SHORT_BUFFER,
        tolerance: BUFFER_RANGE.step,
        question: {
          en: `How many packets of buffer can a classic sender have before its worst delay passes ${DELAY_LIMIT_MS} ms?`,
          ja: `従来の送り手で、最大の遅延が ${DELAY_LIMIT_MS} ms を超えないバッファは最大で何パケットでしょう？`,
        },
        gapLow: {
          en: `The ${CAPACITY} packets in flight on the line add no delay; only the queue does, ${BASE_RTT_MS / CAPACITY} ms a packet. So ${DELAY_LIMIT_MS} ms is a full buffer of ${SHORT_BUFFER} packets; ${SHORT_BUFFER - BUFFER_RANGE.step} packets stay within the limit (${worst(SHORT_BUFFER - BUFFER_RANGE.step)} ms) but are not the largest.`,
          ja: `回線上を流れている ${CAPACITY} パケットは遅延を増やしません。増やすのは待ち行列だけで、1 パケットあたり ${BASE_RTT_MS / CAPACITY} ms です。${DELAY_LIMIT_MS} ms はバッファ ${SHORT_BUFFER} パケットがいっぱいのときです。${SHORT_BUFFER - BUFFER_RANGE.step} パケットも制限内（${worst(SHORT_BUFFER - BUFFER_RANGE.step)} ms）ですが、最大ではありません。`,
        },
        gapHigh: {
          en: `A classic sender fills its buffer before every drop, so the worst queue is the whole buffer, ${BASE_RTT_MS / CAPACITY} ms a packet: ${SHORT_BUFFER + BUFFER_RANGE.step} packets reach ${worst(SHORT_BUFFER + BUFFER_RANGE.step)} ms, past the limit of ${DELAY_LIMIT_MS} ms.`,
          ja: `従来の送り手は捨てられる前に毎回バッファを満たすので、最悪の待ち行列はバッファ全体で、1 パケットあたり ${BASE_RTT_MS / CAPACITY} ms です。${SHORT_BUFFER + BUFFER_RANGE.step} パケットでは ${worst(SHORT_BUFFER + BUFFER_RANGE.step)} ms になり、${DELAY_LIMIT_MS} ms を超えます。`,
        },
        gap: {
          en: `Only the queue adds delay, and the worst queue is the full buffer: ${CAPACITY} packets add one ${BASE_RTT_MS} ms round trip, so each packet of buffer adds ${BASE_RTT_MS / CAPACITY} ms and ${DELAY_LIMIT_MS} ms is ${SHORT_BUFFER} packets; ${SHORT_BUFFER + BUFFER_RANGE.step} packets reach ${worst(SHORT_BUFFER + BUFFER_RANGE.step)} ms. The window in flight on the line itself adds nothing.`,
          ja: `遅延を増やすのは待ち行列だけで、最悪の待ち行列はバッファがいっぱいのときです。${CAPACITY} パケットで 1 往復分（${BASE_RTT_MS} ms）増えるので、バッファ 1 パケットあたり ${BASE_RTT_MS / CAPACITY} ms、${DELAY_LIMIT_MS} ms なら ${SHORT_BUFFER} パケットです。${SHORT_BUFFER + BUFFER_RANGE.step} パケットでは ${worst(SHORT_BUFFER + BUFFER_RANGE.step)} ms になります。回線上を流れている分のウィンドウは遅延を増やしません。`,
        },
      },
    },
  ];
}
