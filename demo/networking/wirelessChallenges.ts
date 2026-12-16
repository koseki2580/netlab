/**
 * The wireless lesson's challenges (REQ-449, estimates REQ-450): goals reached
 * with the station-distance control. Every `reached` and every number in `why`
 * comes from the lesson's radio model (WirelessLinkController: free-space path
 * loss, then the lesson's loss line). Free-space path loss grows with the square
 * of the distance (Friis), so 20 dB per tenfold distance, about 6 dB per doubling.
 */
import type { Challenge } from '../components/LessonChallenges';
import { WirelessLinkController } from '../../src/layers/l1-physical/wireless/WirelessLinkController';
import type { WirelessLinkConfig } from '../../src/types/wireless';
import { runAir, type AirSettings } from './wirelessAir';

/** The lesson's radio: channel 6 at 2437 MHz, 20 dBm. */
export const WIRELESS: WirelessLinkConfig = {
  ssid: 'netlab-wifi',
  channel: 6,
  bandMhz: 2437,
  txPowerDbm: 20,
  lossSeed: 81,
};

/** The distance control, m (1 m steps). */
export const DISTANCE_MIN_M = 5;
export const DISTANCE_MAX_M = 300;

/** The distance the radio-model note uses as its example, m. */
const REFERENCE_M = 200;
/** The RSSI the loss line starts at, dBm. */
const LOSS_START_DBM = -65;
/** How much stronger the second challenge asks for, dB. */
const STRONGER_DB = 6;

const radio = new WirelessLinkController(WIRELESS);
const rssi = (m: number) => radio.rssiForDistance(m);
const loss = (m: number) => radio.lossPctForDistance(m);
/** RSSI gain over the reference distance, as the lesson shows it (one decimal). */
const gainOverReference = (m: number) => Math.round((rssi(m) - rssi(REFERENCE_M)) * 10) / 10;

const inRange = (m: number) => m >= DISTANCE_MIN_M && m <= DISTANCE_MAX_M;
const farthestZeroLoss = (m: number) => loss(m) === 0 && (m === DISTANCE_MAX_M || loss(m + 1) > 0);
const sixDbStronger = (m: number) => gainOverReference(m) === STRONGER_DB;

function firstOnSlider(holds: (m: number) => boolean): number {
  for (let m = DISTANCE_MIN_M; m <= DISTANCE_MAX_M; m++) if (holds(m)) return m;
  throw new Error('no distance on the slider reaches the goal');
}

/** The distance that reaches the first challenge, by the model: 176 m. */
export const ZERO_LOSS_EDGE_M = firstOnSlider(farthestZeroLoss);
/** The distance that reaches the second challenge, by the model: 100 m. */
export const SIX_DB_M = firstOnSlider(sixDbStronger);

const dbm = (value: number) => `${value.toFixed(2)} dBm`;
/** Where the RSSI crosses −65 dBm, m: 20 dB per tenfold distance from the reference. */
const CROSSING_M = REFERENCE_M * 10 ** ((rssi(REFERENCE_M) - LOSS_START_DBM) / 20);

export function wirelessChallenges(
  distance: number,
  played: AirSettings | null = null,
): Challenge[] {
  const next = distance + 1;
  const hasNext = inRange(next);
  const refRssi = rssi(REFERENCE_M);
  const gain = rssi(distance) - refRssi;

  return [
    {
      id: 'zero-loss-edge',
      goal: {
        en: 'Move the station to the farthest distance at which the loss is still 0%.',
        ja: '損失率が 0% のままでいられる、いちばん遠い距離に端末を動かしてください。',
      },
      hint: {
        en: `At ${REFERENCE_M} m the signal is ${refRssi.toFixed(1)} dBm, a little below ${LOSS_START_DBM} dBm. How much nearer must the station be to win back that little, if the signal changes by about 6 dB per doubling of the distance?`,
        ja: `${REFERENCE_M} m では電波は ${refRssi.toFixed(1)} dBm で、${LOSS_START_DBM} dBm より少しだけ弱い値です。距離が 2 倍になるごとに約 6 dB 変わるなら、その少しを取り戻すにはどれだけ近づけばよいでしょう。`,
      },
      reached: farthestZeroLoss(distance),
      why: {
        en: `At ${distance} m the RSSI is ${dbm(rssi(distance))}, and the loss rounds to ${loss(distance)}%.${hasNext ? ` At ${next} m it is ${dbm(rssi(next))}: ${loss(next)}%.` : ''} The signal crosses ${LOSS_START_DBM} dBm near ${CROSSING_M.toFixed(0)} m; the shown loss is a whole percent, so 0% lasts until 0.125 dB below it.`,
        ja: `${distance} m では RSSI が ${dbm(rssi(distance))} で、損失率は四捨五入して ${loss(distance)}% です。${hasNext ? `${next} m では ${dbm(rssi(next))} で ${loss(next)}% になります。` : ''}電波が ${LOSS_START_DBM} dBm を下回るのは約 ${CROSSING_M.toFixed(0)} m です。損失率は整数のパーセントで表示するので、それより 0.125 dB 弱くなるまでは 0% のままです。`,
      },
      // Tolerance 5 m: the 6-dB-per-doubling estimate from the note's 200 m
      // example lands on the −65 dBm crossing (~174 m); the whole-percent
      // rounding moves the edge 2 m further. A linear-in-distance guess misses by far more.
      estimate: {
        unit: { en: 'm', ja: 'm' },
        value: ZERO_LOSS_EDGE_M,
        tolerance: 5,
        question: {
          en: `First, estimate: what is the farthest distance, in m, at which the loss is still 0%? (The control runs from ${DISTANCE_MIN_M} to ${DISTANCE_MAX_M} m in 1 m steps.)`,
          ja: `まず予想：損失率が 0% のままでいられる、いちばん遠い距離は何 m？（距離は ${DISTANCE_MIN_M}〜${DISTANCE_MAX_M} m、1 m 刻み）`,
        },
        gap: {
          en: `The signal is logarithmic in distance: 20 dB per tenfold distance. ${REFERENCE_M} m is ${(LOSS_START_DBM - refRssi).toFixed(1)} dB short of ${LOSS_START_DBM} dBm, and winning back that much takes only a factor of 10^(${(LOSS_START_DBM - refRssi).toFixed(1)} / 20) ≈ ${(REFERENCE_M / CROSSING_M).toFixed(2)} in distance: ${REFERENCE_M} / ${(REFERENCE_M / CROSSING_M).toFixed(2)} ≈ ${CROSSING_M.toFixed(0)} m. The loss is shown as a whole percent, so 0% holds a little further, to ${ZERO_LOSS_EDGE_M} m.`,
          ja: `電波の強さは距離の対数で変わり、距離が 10 倍で 20 dB 弱くなります。${REFERENCE_M} m は ${LOSS_START_DBM} dBm まで ${(LOSS_START_DBM - refRssi).toFixed(1)} dB 足りませんが、それを取り戻すのに必要な距離の比は 10^(${(LOSS_START_DBM - refRssi).toFixed(1)} / 20) ≈ ${(REFERENCE_M / CROSSING_M).toFixed(2)} だけで、${REFERENCE_M} / ${(REFERENCE_M / CROSSING_M).toFixed(2)} ≈ ${CROSSING_M.toFixed(0)} m です。損失率は整数のパーセントで表示するので、0% はもう少し先の ${ZERO_LOSS_EDGE_M} m まで続きます。`,
        },
      },
    },
    {
      id: 'six-db',
      goal: {
        en: `Find the distance at which the RSSI is exactly ${STRONGER_DB}.0 dB stronger than at ${REFERENCE_M} m (${refRssi.toFixed(1)} dBm).`,
        ja: `RSSI が ${REFERENCE_M} m のとき（${refRssi.toFixed(1)} dBm）よりちょうど ${STRONGER_DB}.0 dB 強くなる距離を見つけてください。`,
      },
      hint: {
        en: 'The path loss grows with the square of the distance. How many times less power is 6 dB, and what distance gives that?',
        ja: '伝搬損失は距離の 2 乗で増えます。6 dB は電力で何分の 1 でしょう。それに当たる距離は？',
      },
      reached: sixDbStronger(distance),
      why: {
        en: `At ${distance} m the RSSI is ${dbm(rssi(distance))}, ${gain.toFixed(2)} dB above ${dbm(refRssi)} at ${REFERENCE_M} m. Half the distance means a quarter of the path loss in power, and 10 × log10(4) ≈ 6.02 dB.`,
        ja: `${distance} m では RSSI が ${dbm(rssi(distance))} で、${REFERENCE_M} m の ${dbm(refRssi)} より ${gain.toFixed(2)} dB 強くなります。距離が半分なら伝搬損失は電力で 4 分の 1 になり、10 × log10(4) ≈ 6.02 dB です。`,
      },
      // Tolerance 0: "6 dB per doubling" gives exactly half of 200 m, and the
      // next distances (99 m, 101 m) already show 6.1 and 5.9 dB.
      estimate: {
        unit: { en: 'm', ja: 'm' },
        value: SIX_DB_M,
        tolerance: 0,
        question: {
          en: `First, estimate: at what distance, in m, is the signal ${STRONGER_DB} dB stronger than at ${REFERENCE_M} m?`,
          ja: `まず予想：電波が ${REFERENCE_M} m のときより ${STRONGER_DB} dB 強くなるのは何 m？`,
        },
        gap: {
          en: `Decibels are ratios, not steps: ${STRONGER_DB} dB is four times the power, and free-space path loss goes with the distance squared, so four times the power is half the distance: ${SIX_DB_M} m (+${(rssi(SIX_DB_M) - refRssi).toFixed(2)} dB).`,
          ja: `デシベルは差ではなく比です。${STRONGER_DB} dB は電力で 4 倍で、自由空間の伝搬損失は距離の 2 乗で増えるので、電力 4 倍は距離の半分、${SIX_DB_M} m（+${(rssi(SIX_DB_M) - refRssi).toFixed(2)} dB）です。`,
        },
      },
    },
    {
      id: 'hidden-but-through',
      goal: {
        en: 'Get both stations’ frames to the AP while B still cannot hear A.',
        ja: 'B に A が聞こえないまま、両方の端末のフレームを AP に届けてください。',
      },
      hint: {
        en: 'B cannot hear A, but who is heard by both? What could it tell B?',
        ja: 'B に A は聞こえません。では、両方に聞こえるのはだれでしょう。それは B に何を伝えられますか。',
      },
      reached:
        played !== null &&
        played.carrierSense &&
        !played.bHearsA &&
        runAir(played).delivered.length === 2,
      why: {
        en: 'The AP’s CTS answered A, and B heard it: it carries how long the channel is taken, so B waited for a station it cannot hear. Carrier sense listens for energy; the NAV remembers what a frame announced.',
        ja: 'AP の CTS は A への返事ですが、B にも聞こえます。そこにチャネルが使われる時間が書いてあるので、B は聞こえない相手のためにも待てました。キャリアセンスは電波そのものを聞き、NAV はフレームが予告した時間を覚えます。',
      },
    },
  ];
}
