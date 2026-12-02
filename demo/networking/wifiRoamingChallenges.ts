/**
 * The Wi-Fi roaming lesson's challenges (REQ-449, estimates REQ-450): goals
 * reached with the lesson's RADIUS round-trip, roam-threshold, switching-mode
 * and destination controls. Every `reached` and every number in `why` comes from
 * the model in wifiRoaming.ts (roam time, the corridor walk, the CAPWAP path).
 * Full re-authentication is 802.1X/EAP over RADIUS (IEEE 802.1X, RFC 3579);
 * 802.11r is IEEE 802.11 fast BSS transition; CAPWAP is RFC 5415.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  AIR_EXCHANGE_MS,
  APS,
  CALL_GAP_BUDGET_MS,
  DEFAULT_POLICY,
  EAP_ROUND_TRIPS,
  callVerdict,
  packetPath,
  roamTime,
  walk,
  type ApId,
  type Switching,
} from './wifiRoaming';

/** The RADIUS round-trip slider, ms. */
export const RADIUS_RANGE_MS = { min: 5, max: 60, step: 5 } as const;
/** The roam-threshold slider, dBm. */
export const THRESHOLD_RANGE_DBM = { min: -85, max: -60, step: 5 } as const;
/** The destinations the CAPWAP card offers for Phone B. */
export const DESTINATIONS: readonly ApId[] = ['AP2', 'AP3'];
const MODES: readonly Switching[] = ['central', 'local'];

/** How weak the first challenge asks the phone to let AP1 get before leaving it, dBm. */
const STICKY_DBM = -85;

export interface RoamingControls {
  readonly radiusRttMs: number;
  readonly thresholdDbm: number;
  readonly mode: Switching;
  readonly dstAp: ApId;
}

const fullRoamMs = (radiusRttMs: number) => roamTime('full-8021x', radiusRttMs).totalMs;
const survives = (radiusRttMs: number) => callVerdict(fullRoamMs(radiusRttMs)).survives;
const longestSurviving = (radiusRttMs: number) =>
  survives(radiusRttMs) &&
  (radiusRttMs === RADIUS_RANGE_MS.max || !survives(radiusRttMs + RADIUS_RANGE_MS.step));

/** The RADIUS round trip that reaches the first challenge, by the model: 15 ms. */
export const LONGEST_RADIUS_RTT_MS = (() => {
  for (let ms = RADIUS_RANGE_MS.max; ms >= RADIUS_RANGE_MS.min; ms -= RADIUS_RANGE_MS.step) {
    if (survives(ms)) return ms;
  }
  throw new Error('no RADIUS round trip on the slider keeps the call');
})();

/** The fewest cable links any mode and destination give. */
const FEWEST_LINKS = Math.min(
  ...MODES.flatMap((mode) => DESTINATIONS.map((dst) => packetPath(mode, dst).wiredLinks)),
);

const dbm = (value: number) => `${value.toFixed(1)} dBm`;
/** The air exchanges of a full re-authentication, ms (everything but EAP). */
const AIR_MS = fullRoamMs(0);

export function wifiRoamingChallenges(controls: RoamingControls): Challenge[] {
  const { radiusRttMs, thresholdDbm, mode, dstAp } = controls;
  const total = fullRoamMs(radiusRttMs);
  const slower = radiusRttMs + RADIUS_RANGE_MS.step;
  const hasSlower = slower <= RADIUS_RANGE_MS.max;

  const walked = walk({ ...DEFAULT_POLICY, thresholdDbm });
  const firstRoam = walked.roams[0];
  const usual = walk({ ...DEFAULT_POLICY, thresholdDbm: THRESHOLD_RANGE_DBM.max }).roams[0];
  const sticky = firstRoam !== undefined && firstRoam.fromDbm < STICKY_DBM;

  const path = packetPath(mode, dstAp);
  const fewest = path.wiredLinks === FEWEST_LINKS;
  const central = packetPath('central', dstAp);

  return [
    {
      id: 'radius-budget',
      goal: {
        en: `Find the longest RADIUS round trip at which a full 802.1X roam still keeps the call (≤ ${CALL_GAP_BUDGET_MS} ms).`,
        ja: `802.1X をやり直すローミングでも通話が切れない（${CALL_GAP_BUDGET_MS} ms 以内）、いちばん長い RADIUS の往復時間を見つけてください。`,
      },
      hint: {
        en: `The gap is not only the RADIUS trips: what else does the phone exchange with the new AP, and how long does that take?`,
        ja: '途切れるのは RADIUS の往復だけではありません。電話は新しい AP とほかに何をやりとりし、それに何 ms かかるでしょう。',
      },
      reached: longestSurviving(radiusRttMs),
      why: {
        en: `${EAP_ROUND_TRIPS} × ${radiusRttMs} ms of EAP plus ${AIR_MS} ms of frame exchanges with the AP is ${total} ms, within ${CALL_GAP_BUDGET_MS} ms.${hasSlower ? ` At ${slower} ms it would be ${fullRoamMs(slower)} ms, and the call breaks up.` : ''}`,
        ja: `EAP の ${EAP_ROUND_TRIPS} × ${radiusRttMs} ms に、AP とのフレーム交換 ${AIR_MS} ms を足して ${total} ms で、${CALL_GAP_BUDGET_MS} ms に収まります。${hasSlower ? `${slower} ms にすると ${fullRoamMs(slower)} ms になり、通話が途切れます。` : ''}`,
      },
      // Tolerance 0: the slider moves in 5 ms steps and (150 − 20) / 8 = 16.25 ms
      // allows only 15; forgetting the 20 ms of air exchanges gives 150 / 8 ≈ 19,
      // which rounds to the next step, 20 ms, which already breaks the call.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: LONGEST_RADIUS_RTT_MS,
        tolerance: 0,
        question: {
          en: `First, estimate: what is the longest RADIUS round trip, in ms, at which a full 802.1X roam stays within ${CALL_GAP_BUDGET_MS} ms? (The slider runs from ${RADIUS_RANGE_MS.min} to ${RADIUS_RANGE_MS.max} ms in ${RADIUS_RANGE_MS.step} ms steps.)`,
          ja: `まず予想：802.1X をやり直すローミングが ${CALL_GAP_BUDGET_MS} ms に収まる、いちばん長い RADIUS の往復時間は何 ms？（スライダーは ${RADIUS_RANGE_MS.min}〜${RADIUS_RANGE_MS.max} ms、${RADIUS_RANGE_MS.step} ms 刻み）`,
        },
        gap: {
          en: `The ${CALL_GAP_BUDGET_MS} ms pays for the whole roam: ${AIR_MS} ms goes to the frame exchanges with the AP (${AIR_MS / AIR_EXCHANGE_MS} × ${AIR_EXCHANGE_MS} ms), so only ${CALL_GAP_BUDGET_MS - AIR_MS} ms are left for ${EAP_ROUND_TRIPS} round trips: ${((CALL_GAP_BUDGET_MS - AIR_MS) / EAP_ROUND_TRIPS).toFixed(2)} ms each, ${LONGEST_RADIUS_RTT_MS} ms on the slider. At ${LONGEST_RADIUS_RTT_MS + RADIUS_RANGE_MS.step} ms the roam takes ${fullRoamMs(LONGEST_RADIUS_RTT_MS + RADIUS_RANGE_MS.step)} ms.`,
          ja: `${CALL_GAP_BUDGET_MS} ms はローミング全体で使います。AP とのフレーム交換に ${AIR_MS} ms（${AIR_MS / AIR_EXCHANGE_MS} × ${AIR_EXCHANGE_MS} ms）かかるので、${EAP_ROUND_TRIPS} 往復に残るのは ${CALL_GAP_BUDGET_MS - AIR_MS} ms、1 往復 ${((CALL_GAP_BUDGET_MS - AIR_MS) / EAP_ROUND_TRIPS).toFixed(2)} ms で、スライダーでは ${LONGEST_RADIUS_RTT_MS} ms です。${LONGEST_RADIUS_RTT_MS + RADIUS_RANGE_MS.step} ms ではローミングに ${fullRoamMs(LONGEST_RADIUS_RTT_MS + RADIUS_RANGE_MS.step)} ms かかります。`,
        },
      },
    },
    {
      id: 'sticky-client',
      goal: {
        en: `Make the phone a sticky client: let it stay on ${APS[0]!.id} until that AP is weaker than ${STICKY_DBM} dBm.`,
        ja: `電話を「しがみつくクライアント」にしてください。${APS[0]!.id} の電波が ${STICKY_DBM} dBm より弱くなるまで離れないようにします。`,
      },
      hint: {
        en: `The phone leaves only when two conditions hold. At −60 to −80 dBm it always roams at the same place: which of the two conditions decides there?`,
        ja: '電話が離れるのは 2 つの条件がそろったときだけです。−60〜−80 dBm ではいつも同じ場所でローミングします。そこで決め手になっているのは、2 つの条件のどちらでしょう。',
      },
      reached: sticky,
      why: firstRoam
        ? {
            en: `With a ${thresholdDbm} dBm threshold the phone leaves ${firstRoam.from} only at ${firstRoam.atM} m, at ${dbm(firstRoam.fromDbm)}, when ${firstRoam.to} is ${dbm(firstRoam.toDbm)}. With any threshold from −60 to −80 dBm it roams at ${usual?.atM} m: there the ${DEFAULT_POLICY.marginDb} dB margin decides, not the threshold.`,
            ja: `しきい値 ${thresholdDbm} dBm では、電話は ${firstRoam.atM} m で、${firstRoam.from} が ${dbm(firstRoam.fromDbm)}、${firstRoam.to} が ${dbm(firstRoam.toDbm)} になってやっと離れます。しきい値が −60〜−80 dBm なら、どれでも ${usual?.atM} m でローミングします。そこで決めているのは、しきい値ではなく ${DEFAULT_POLICY.marginDb} dB の差の条件です。`,
          }
        : {
            en: 'With this threshold the phone never roams.',
            ja: 'このしきい値では、電話は一度もローミングしません。',
          },
    },
    {
      id: 'fewest-links',
      goal: {
        en: 'Get Phone A’s voice packets to Phone B over the fewest cable links possible.',
        ja: '電話 A の音声パケットを、できるだけ少ないケーブル区間で電話 B に届けてください。',
      },
      hint: {
        en: 'Which mode keeps the controller out of the path, and where must Phone B be for the path to turn back at the first switch?',
        ja: 'コントローラを経路から外すのはどちらのモードでしょう。経路が最初のスイッチで折り返すには、電話 B はどこにいればよいでしょう。',
      },
      reached: fewest,
      why: {
        en: `${path.hops.join(' → ')}: ${path.wiredLinks} cable links. With central switching the same call takes ${central.wiredLinks}, because every frame goes to the WLC and back.`,
        ja: `${path.hops.map((hop) => hop.replace('Phone ', '電話 ')).join(' → ')}：ケーブル ${path.wiredLinks} 区間です。セントラルスイッチングでは、すべてのフレームが WLC まで行って戻るので、同じ通話でも ${central.wiredLinks} 区間かかります。`,
      },
    },
  ];
}
