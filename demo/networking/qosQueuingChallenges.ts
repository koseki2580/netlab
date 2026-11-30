/**
 * The QoS queuing lesson's challenges (REQ-449): goals reached with the
 * lesson's own controls — the token bucket's depth (Bc) in part 1, the
 * scheduler and the wrongly marked backup in part 2. Every `reached` and every
 * number in `why` comes from police / shape / runLink in qosQueuing.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  BC_BITS,
  BULK_BYTES,
  BURST_MBPS,
  BURST_ON_US,
  CIR_BPS,
  PRIORITY_BPS,
  customerTraffic,
  police,
  runLink,
  shape,
  type Scheduler,
} from './qosQueuing';

/** The depth slider's step, kbit. */
export const DEPTH_STEP_KBIT = 10;
export const DEPTH_MIN_KBIT = BC_BITS / 1000;
export const DEPTH_MAX_KBIT = 1500;
/** The shaper's delay limit in challenge 3, ms. */
export const SHAPER_LIMIT_MS = 25;
/** What bulk must keep in challenge 2, Mbit/s; voice's delay limit there, ms. */
export const BULK_FLOOR_MBPS = 7.5;
export const VOICE_LIMIT_MS = 5;

export interface QosState {
  readonly depthKbit: number;
  readonly scheduler: Scheduler;
  readonly rogueEf: boolean;
}

export const INITIAL_QOS: QosState = {
  depthKbit: DEPTH_MIN_KBIT,
  scheduler: 'fifo',
  rogueEf: false,
};

const traffic = customerTraffic();
/** One bulk packet, kbit: the policer's granularity (12 kbit). */
export const PACKET_KBIT = (BULK_BYTES * 8) / 1000;
/** The last packet of a burst arrives one packet gap before the burst ends (99.2 ms). */
const LAST_ARRIVAL_US = BURST_ON_US - (PACKET_KBIT * 1000) / BURST_MBPS;
const BURST_KBIT = (BURST_MBPS * BURST_ON_US) / 1000;
const REFILL_KBIT = (CIR_BPS * LAST_ARRIVAL_US) / 1e9;
/** The exact depth at which the policer stops dropping (1004 kbit, between two slider steps). */
const NEEDED_KBIT = BURST_KBIT - REFILL_KBIT;
const ms = (us: number) => Math.round(us / 100) / 10;
const one = (value: number) => Math.round(value * 10) / 10;

/** The depths on the slider, shallowest first, kbit. */
const DEPTHS: readonly number[] = Array.from(
  { length: (DEPTH_MAX_KBIT - DEPTH_MIN_KBIT) / DEPTH_STEP_KBIT + 1 },
  (_, i) => DEPTH_MIN_KBIT + i * DEPTH_STEP_KBIT,
);
// The values the goals ask for, found by the token-bucket models across the slider.
/** The smallest slider depth at which the policer drops nothing (1010 kbit). */
const NO_DROP_KBIT = DEPTHS.find((d) => police(traffic, CIR_BPS, d * 1000).droppedPackets === 0)!;
/** The smallest slider depth at which the shaper holds nothing past the limit (880 kbit). */
const SHAPER_KBIT = DEPTHS.find(
  (d) => shape(traffic, CIR_BPS, d * 1000).maxDelayUs <= SHAPER_LIMIT_MS * 1000,
)!;
const holdMs = (kbit: number) => ms(shape(traffic, CIR_BPS, kbit * 1000).maxDelayUs);
/** What drains at the CIR within the shaper's limit, kbit (125). */
const LIMIT_KBIT = (CIR_BPS / 1000) * (SHAPER_LIMIT_MS / 1000);
/** What the CIR refills over a whole burst, kbit (500). */
const BURST_REFILL_KBIT = (CIR_BPS * BURST_ON_US) / 1e9;
const KBIT = { en: 'kbit', ja: 'kbit' } as const;

export function qosQueuingChallenges(state: QosState): Challenge[] {
  const depth = state.depthKbit;
  const below = depth - DEPTH_STEP_KBIT;
  const policed = police(traffic, CIR_BPS, depth * 1000);
  const policedBelow = police(traffic, CIR_BPS, below * 1000);
  const shaped = shape(traffic, CIR_BPS, depth * 1000);
  const shapedBelow = shape(traffic, CIR_BPS, below * 1000);
  const link = runLink({ scheduler: state.scheduler, rogueEf: state.rogueEf });

  // 1. The smallest depth at which the policer drops nothing, within one packet (1000 or 1010 kbit).
  const policerSmallest = Math.abs(depth - NEEDED_KBIT) <= PACKET_KBIT;
  // 2. Backup wrongly EF: bulk keeps ≥ 7.5 Mbit/s and voice waits < 5 ms.
  const rogueContained =
    state.rogueEf &&
    link.bulk.mbpsDuringTransfer >= BULK_FLOOR_MBPS &&
    link.voice.maxDelayUs < VOICE_LIMIT_MS * 1000;
  // 3. The smallest depth at which the shaper holds nothing longer than 25 ms.
  const limitUs = SHAPER_LIMIT_MS * 1000;
  const shaperSmallest =
    shaped.maxDelayUs <= limitUs && below >= DEPTH_MIN_KBIT && shapedBelow.maxDelayUs > limitUs;

  return [
    {
      id: 'policer-no-drop',
      goal: {
        en: `Find the smallest bucket depth (Bc) at which the policer drops no packet of the customer's bursts. The slider moves in ${DEPTH_STEP_KBIT} kbit steps and a packet is ${BULK_BYTES} bytes (${PACKET_KBIT} kbit), so a depth within one packet of the exact answer counts.`,
        ja: `顧客のバーストを 1 パケットも捨てずにポリサーが通せる、いちばん小さいバケットの深さ（Bc）を見つけてください。スライダーは ${DEPTH_STEP_KBIT} kbit 刻みで、パケット 1 個は ${BULK_BYTES} バイト（${PACKET_KBIT} kbit）なので、正確な答えとの差が 1 パケット以内なら正解です。`,
      },
      hint: {
        en: `A burst sends 15 Mbit/s for 100 ms while the bucket refills at ${CIR_BPS / 1e6} Mbit/s. How many bits arrive beyond what the refill covers?`,
        ja: `バーストは 15 Mbit/s で 100 ms 続き、その間バケットは ${CIR_BPS / 1e6} Mbit/s でしか補充されません。補充で賄えない分は何ビットでしょう。`,
      },
      reached: policerSmallest,
      why: {
        en: `A 100 ms burst at 15 Mbit/s is ${BURST_KBIT} kbit; the ${CIR_BPS / 1e6} Mbit/s refill covers about 500 kbit of it, so the bucket must hold the other 1000 kbit or so. Exactly: the last packet of each burst arrives at ${LAST_ARRIVAL_US / 1000} ms, when the refill has added only ${REFILL_KBIT} kbit, so the bucket needs ${NEEDED_KBIT} kbit — between two slider steps. At ${depth} kbit the policer drops ${policed.droppedPackets} of ${policed.offeredPackets} packets${policed.droppedPackets > 0 ? ` (the last packet of each burst finds the bucket ${Math.round(NEEDED_KBIT - depth)} kbit short)` : ''}; at ${below} kbit it drops ${policedBelow.droppedPackets}. Any depth within one ${PACKET_KBIT} kbit packet of ${NEEDED_KBIT} kbit counts, so ${depth} kbit does.`,
        ja: `15 Mbit/s で 100 ms のバーストは ${BURST_KBIT} kbit です。${CIR_BPS / 1e6} Mbit/s の補充で賄えるのは約 500 kbit なので、残りの約 1000 kbit をバケットが持っていなければなりません。正確には、各バーストの最後のパケットは ${LAST_ARRIVAL_US / 1000} ms に着き、それまでの補充は ${REFILL_KBIT} kbit だけなので、必要な深さは ${NEEDED_KBIT} kbit です（スライダーの目盛りの間）。${depth} kbit ではポリサーが捨てるのは ${policed.offeredPackets} 個中 ${policed.droppedPackets} 個${policed.droppedPackets > 0 ? `（各バーストの最後のパケットのとき、バケットが ${Math.round(NEEDED_KBIT - depth)} kbit 足りません）` : ''}、${below} kbit では ${policedBelow.droppedPackets} 個です。${NEEDED_KBIT} kbit との差が 1 パケット（${PACKET_KBIT} kbit）以内なら正解なので、${depth} kbit も正解です。`,
      },
      estimate: {
        unit: KBIT,
        value: NO_DROP_KBIT,
        // One packet, as the goal itself allows: the policer decides packet by packet.
        tolerance: PACKET_KBIT,
        question: {
          en: 'First, estimate: the smallest bucket depth (Bc) at which the policer drops no packet, in kbit?',
          ja: 'まず予想：ポリサーが 1 パケットも捨てない、いちばん小さいバケットの深さ（Bc）は何 kbit？',
        },
        gapLow: {
          en: `Below ${NEEDED_KBIT} kbit the last packet of each burst finds the bucket short. The refill covers less than it seems: ${CIR_BPS / 1e6} Mbit/s for the ${LAST_ARRIVAL_US / 1000} ms until that packet is only ${REFILL_KBIT} kbit, so the bucket must hold the other ${NEEDED_KBIT} kbit of the ${BURST_KBIT} kbit burst; the smallest slider depth that drops nothing is ${NO_DROP_KBIT} kbit.`,
          ja: `${NEEDED_KBIT} kbit 未満では、各バーストの最後のパケットのときにバケットが足りません。補充は思ったほど多くありません。最後のパケットまでの ${LAST_ARRIVAL_US / 1000} ms に ${CIR_BPS / 1e6} Mbit/s で補充されるのは ${REFILL_KBIT} kbit だけなので、${BURST_KBIT} kbit のバーストのうち残りの ${NEEDED_KBIT} kbit をバケットが持たなければなりません。何も捨てない最小のスライダーの深さは ${NO_DROP_KBIT} kbit です。`,
        },
        gapHigh: {
          en: `The bucket does not have to hold the whole ${BURST_KBIT} kbit burst: it refills at ${CIR_BPS / 1e6} Mbit/s while the burst arrives, ${REFILL_KBIT} kbit by the last packet at ${LAST_ARRIVAL_US / 1000} ms. So ${NEEDED_KBIT} kbit is enough, and the smallest slider depth that drops nothing is ${NO_DROP_KBIT} kbit.`,
          ja: `バケットが ${BURST_KBIT} kbit のバースト全部を持つ必要はありません。バーストが届く間も ${CIR_BPS / 1e6} Mbit/s で補充され、最後のパケットが着く ${LAST_ARRIVAL_US / 1000} ms までに ${REFILL_KBIT} kbit 増えるからです。${NEEDED_KBIT} kbit あれば足り、何も捨てない最小のスライダーの深さは ${NO_DROP_KBIT} kbit です。`,
        },
        gap: {
          en: `The bucket does not have to hold the whole ${BURST_KBIT} kbit burst: it refills at ${CIR_BPS / 1e6} Mbit/s while the burst arrives. By the last packet, at ${LAST_ARRIVAL_US / 1000} ms, the refill has added ${REFILL_KBIT} kbit, so the bucket must hold ${NEEDED_KBIT} kbit; the smallest slider depth that drops nothing is ${NO_DROP_KBIT} kbit.`,
          ja: `バケットが ${BURST_KBIT} kbit のバースト全部を持つ必要はありません。バーストが届く間も ${CIR_BPS / 1e6} Mbit/s で補充されるからです。最後のパケットが着く ${LAST_ARRIVAL_US / 1000} ms までに補充は ${REFILL_KBIT} kbit になるので、バケットに要るのは ${NEEDED_KBIT} kbit です。何も捨てない最小のスライダーの深さは ${NO_DROP_KBIT} kbit です。`,
        },
      },
    },
    {
      id: 'rogue-contained',
      goal: {
        en: `In part 2, with the backup wrongly marked EF, keep the bulk transfer at ${BULK_FLOOR_MBPS} Mbit/s or more while no voice packet waits ${VOICE_LIMIT_MS} ms or longer.`,
        ja: `パート 2 で、バックアップが誤って EF に印付けされたまま、バルク転送に ${BULK_FLOOR_MBPS} Mbit/s 以上を残しつつ、音声パケットの待ちを ${VOICE_LIMIT_MS} ms 未満に抑えてください。`,
      },
      hint: {
        en: 'Strict priority keeps voice fast, but what stops everything marked EF from taking the whole link?',
        ja: '完全優先なら音声は速く送れますが、EF の印が付いたものがリンクを使い切らないよう止めるのは何でしょう。',
      },
      reached: rogueContained,
      why: {
        en: `The priority class is policed to ${PRIORITY_BPS / 1e6} Mbit/s, so EF goes first but cannot take more: bulk keeps ${one(link.bulk.mbpsDuringTransfer)} Mbit/s and voice waits at most ${ms(link.voice.maxDelayUs)} ms. The policer cannot tell calls from the backup, though, so voice loses ${link.voice.lossPct} % — the real fix is the marking.`,
        ja: `優先クラスは ${PRIORITY_BPS / 1e6} Mbit/s にポリシングされるので、EF は先に送られてもそれ以上は使えません。バルクには ${one(link.bulk.mbpsDuringTransfer)} Mbit/s が残り、音声の待ちは最大 ${ms(link.voice.maxDelayUs)} ms です。ただしポリサーは通話とバックアップを区別できず、音声も ${link.voice.lossPct} % 失われます。本当に直すべきはマーキングです。`,
      },
    },
    {
      id: 'shaper-delay',
      goal: {
        en: `Find the smallest bucket depth (Bc), to ${DEPTH_STEP_KBIT} kbit, at which the shaper holds no packet longer than ${SHAPER_LIMIT_MS} ms.`,
        ja: `シェーパーがどのパケットも ${SHAPER_LIMIT_MS} ms より長く待たせない、いちばん小さいバケットの深さ（Bc）を ${DEPTH_STEP_KBIT} kbit 単位で見つけてください。`,
      },
      hint: {
        en: `What the bucket cannot hold waits in the queue and drains at ${CIR_BPS / 1e6} Mbit/s. How many bits drain in ${SHAPER_LIMIT_MS} ms?`,
        ja: `バケットに入りきらない分はキューで待ち、${CIR_BPS / 1e6} Mbit/s で出ていきます。${SHAPER_LIMIT_MS} ms で出ていくのは何ビットでしょう。`,
      },
      reached: shaperSmallest,
      why: {
        en: `At ${CIR_BPS / 1e6} Mbit/s, ${SHAPER_LIMIT_MS} ms drains ${(CIR_BPS / 1000) * (SHAPER_LIMIT_MS / 1000)} kbit, so the bucket must be deep enough that no more than that is ever left waiting. At ${depth} kbit the longest hold is ${ms(shaped.maxDelayUs)} ms with at most ${shaped.maxQueueBytes / 1000} KB queued; at ${below} kbit it is ${ms(shapedBelow.maxDelayUs)} ms.`,
        ja: `${CIR_BPS / 1e6} Mbit/s では ${SHAPER_LIMIT_MS} ms に ${(CIR_BPS / 1000) * (SHAPER_LIMIT_MS / 1000)} kbit が出ていきます。キューに残る分がそれ以下になるだけの深さがバケットに要ります。${depth} kbit では最大の待ちは ${ms(shaped.maxDelayUs)} ms、キューは最大 ${shaped.maxQueueBytes / 1000} KB です。${below} kbit では ${ms(shapedBelow.maxDelayUs)} ms です。`,
      },
      estimate: {
        unit: KBIT,
        value: SHAPER_KBIT,
        // One slider step: the reasoned 875 kbit lies between two 10 kbit steps.
        tolerance: DEPTH_STEP_KBIT,
        question: {
          en: `First, estimate: the smallest bucket depth (Bc) at which the shaper holds no packet longer than ${SHAPER_LIMIT_MS} ms, in kbit?`,
          ja: `まず予想：シェーパーがどのパケットも ${SHAPER_LIMIT_MS} ms より長く待たせない、いちばん小さいバケットの深さ（Bc）は何 kbit？`,
        },
        gapLow: {
          en: `The queue may keep only ${LIMIT_KBIT} kbit, what ${CIR_BPS / 1e6} Mbit/s drains in ${SHAPER_LIMIT_MS} ms, and the refill sends only about ${BURST_REFILL_KBIT} kbit during the ${BURST_ON_US / 1000} ms burst. The bucket has to cover the rest of the ${BURST_KBIT} kbit: about ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit. ${SHAPER_KBIT - DEPTH_STEP_KBIT} kbit already holds a packet ${holdMs(SHAPER_KBIT - DEPTH_STEP_KBIT)} ms; ${SHAPER_KBIT} kbit holds at most ${holdMs(SHAPER_KBIT)} ms.`,
          ja: `キューに残してよいのは ${CIR_BPS / 1e6} Mbit/s で ${SHAPER_LIMIT_MS} ms に出ていく ${LIMIT_KBIT} kbit だけで、${BURST_ON_US / 1000} ms のバーストの間の補充も約 ${BURST_REFILL_KBIT} kbit だけです。${BURST_KBIT} kbit の残りはバケットが受け持つので、約 ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit 要ります。${SHAPER_KBIT - DEPTH_STEP_KBIT} kbit ではもう ${holdMs(SHAPER_KBIT - DEPTH_STEP_KBIT)} ms 待つパケットが出ます。${SHAPER_KBIT} kbit なら最大 ${holdMs(SHAPER_KBIT)} ms です。`,
        },
        gapHigh: {
          en: `The bucket is not all that serves the ${BURST_KBIT} kbit burst: the ${CIR_BPS / 1e6} Mbit/s refill sends about ${BURST_REFILL_KBIT} kbit during the ${BURST_ON_US / 1000} ms, and a shaper may also keep ${LIMIT_KBIT} kbit waiting (${SHAPER_LIMIT_MS} ms at ${CIR_BPS / 1e6} Mbit/s) — it delays, it does not drop. So the bucket needs only about ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit: ${SHAPER_KBIT} kbit holds at most ${holdMs(SHAPER_KBIT)} ms.`,
          ja: `${BURST_KBIT} kbit のバーストを受け持つのはバケットだけではありません。${BURST_ON_US / 1000} ms の間に ${CIR_BPS / 1e6} Mbit/s の補充で約 ${BURST_REFILL_KBIT} kbit が送られ、シェーパーは捨てずに待たせるので、キューにも ${LIMIT_KBIT} kbit（${CIR_BPS / 1e6} Mbit/s で ${SHAPER_LIMIT_MS} ms 分）まで残せます。バケットに要るのは約 ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit だけで、${SHAPER_KBIT} kbit なら最大の待ちは ${holdMs(SHAPER_KBIT)} ms です。`,
        },
        gap: {
          en: `The bucket is not all that serves the ${BURST_KBIT} kbit burst: the ${CIR_BPS / 1e6} Mbit/s refill sends about ${BURST_REFILL_KBIT} kbit during the ${BURST_ON_US / 1000} ms, and the queue may keep ${LIMIT_KBIT} kbit (${SHAPER_LIMIT_MS} ms at ${CIR_BPS / 1e6} Mbit/s). So the bucket needs only about ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit: ${SHAPER_KBIT} kbit holds at most ${holdMs(SHAPER_KBIT)} ms, ${SHAPER_KBIT - DEPTH_STEP_KBIT} kbit ${holdMs(SHAPER_KBIT - DEPTH_STEP_KBIT)} ms.`,
          ja: `${BURST_KBIT} kbit のバーストを受け持つのはバケットだけではありません。${BURST_ON_US / 1000} ms の間に ${CIR_BPS / 1e6} Mbit/s の補充で約 ${BURST_REFILL_KBIT} kbit が送られ、キューにも ${LIMIT_KBIT} kbit（${CIR_BPS / 1e6} Mbit/s で ${SHAPER_LIMIT_MS} ms 分）までは残せます。そのためバケットに要るのは約 ${BURST_KBIT} − ${BURST_REFILL_KBIT} − ${LIMIT_KBIT} = ${BURST_KBIT - BURST_REFILL_KBIT - LIMIT_KBIT} kbit だけです。${SHAPER_KBIT} kbit なら最大の待ちは ${holdMs(SHAPER_KBIT)} ms、${SHAPER_KBIT - DEPTH_STEP_KBIT} kbit では ${holdMs(SHAPER_KBIT - DEPTH_STEP_KBIT)} ms です。`,
        },
      },
    },
  ];
}
