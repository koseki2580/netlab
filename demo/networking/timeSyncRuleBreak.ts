/**
 * "What if a rule broke?" for the time-sync lesson (REQ-451): in PTP's delay
 * request-response mechanism (IEEE 1588-2019 §11.3) the slave subtracts the
 * correctionField of Sync and of Delay_Req (returned in Delay_Resp) when it
 * computes the mean path delay and its offset from the master; an end-to-end
 * transparent clock adds each message's residence time to that field.
 *
 * The broken rule: the transparent clock still fills in the field, but the
 * slave leaves it out, so the queues come back into its arithmetic.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { PTP_SCENE, ptp } from './timeSync';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

/** ns as the lesson prints them: µs from 1,000 ns. */
export function nsText(value: number): string {
  const abs = Math.abs(value);
  return abs >= 1000 ? `${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 2)} µs` : `${abs} ns`;
}

export function timeSyncRuleBreak(): RuleBreakSpec {
  const on = ptp(PTP_SCENE, 'transparent');
  const off = ptp(PTP_SCENE, 'transparent', { useCorrection: false });
  const ordinary = ptp(PTP_SCENE, 'ordinary');
  const { syncWaitNs, delayReqWaitNs } = PTP_SCENE;
  const claims: Record<string, number> = {
    unchanged: Math.abs(on.errorNs),
    'like-ordinary': Math.abs(ordinary.errorNs),
    'whole-wait': syncWaitNs,
    zero: 0,
  };
  const answer = Object.keys(claims).find((id) => claims[id] === Math.abs(off.errorNs)) ?? 'none';
  const sync = nsText(syncWaitNs);
  const delayReq = nsText(delayReqWaitNs);
  return {
    id: 'time-sync-correction-field',
    rule: {
      en: 'The slave subtracts the correctionField of Sync and of Delay_Req, where a transparent clock has added each message’s residence time (IEEE 1588-2019 §11.3).',
      ja: 'スレーブは、トランスペアレントクロックが各メッセージの滞留時間を書き足した correctionField を、Sync と Delay_Req の両方について差し引きます（IEEE 1588-2019 §11.3）。',
    },
    question: {
      en: `Back to the PTP scene: Sync waits ${sync} in the switch, Delay_Req ${delayReq}, and the switch is a transparent clock that writes both waits into correctionField. If the slave ignored correctionField, how far off would its clock be?`,
      ja: `PTP の場面に戻ります。Sync はスイッチで ${sync}、Delay_Req は ${delayReq} 待ち、スイッチは両方の待ち時間を correctionField に書き込むトランスペアレントクロックです。スレーブが correctionField を無視したら、時計はどれだけずれるでしょう？`,
    },
    options: [
      {
        id: 'unchanged',
        label: {
          en: `About ${nsText(claims.unchanged!)}, as before: the switch already did the correcting.`,
          ja: `前と同じ約 ${nsText(claims.unchanged!)}。補正はスイッチがもう済ませているから。`,
        },
      },
      {
        id: 'like-ordinary',
        label: {
          en: `About ${nsText(claims['like-ordinary']!)}, as through an ordinary switch.`,
          ja: `約 ${nsText(claims['like-ordinary']!)}。普通のスイッチを通ったときと同じ。`,
        },
      },
      {
        id: 'whole-wait',
        label: {
          en: `About ${sync}: the whole Sync wait.`,
          ja: `約 ${sync}。Sync の待ち時間がまるごと。`,
        },
      },
      {
        id: 'zero',
        label: { en: 'None at all.', ja: 'まったくずれない。' },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, the slave takes both residence times out, and only half the fibres’ own difference is left: ${nsText(on.errorNs)} (mean path delay ${nsText(on.meanPathDelayNs)}).`,
      ja: `規則があると、スレーブは 2 つの滞留時間を取り除くので、残るのはファイバそのものの差の半分だけで、${nsText(on.errorNs)} です（平均経路遅延 ${nsText(on.meanPathDelayNs)}）。`,
    },
    withoutRule: {
      en: `Without it, the ${sync} and ${delayReq} waits stay in the timestamps, and the slave is ${nsText(off.errorNs)} off (mean path delay ${nsText(off.meanPathDelayNs)}): exactly as through an ordinary switch, although the switch measured every wait.`,
      ja: `規則がないと、${sync} と ${delayReq} の待ち時間がタイムスタンプに残ったままになり、スレーブは ${nsText(off.errorNs)} ずれます（平均経路遅延 ${nsText(off.meanPathDelayNs)}）。スイッチがすべての待ち時間を測っていても、普通のスイッチを通ったときとまったく同じです。`,
    },
    protects: {
      en: `The correction only counts if the slave uses it. A queue that holds Sync for ${sync} and Delay_Req for ${delayReq} is asymmetry that the four timestamps cannot see; subtracting the measured residence times is what turns ${nsText(off.errorNs)} into ${nsText(on.errorNs)}.`,
      ja: `補正は、スレーブが使って初めて意味を持ちます。Sync を ${sync}、Delay_Req を ${delayReq} 待たせるキューは、4 つのタイムスタンプからは見えない偏りです。測った滞留時間を差し引くことで、${nsText(off.errorNs)} のずれが ${nsText(on.errorNs)} になります。`,
    },
  };
}
