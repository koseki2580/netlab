/**
 * "What if a rule broke?" for the optical lesson (REQ-451): an optic is only
 * specified for a range of lengths, and the power budget does not show it.
 * IEEE 802.3 §52.5 specifies 10GBASE-SR (850 nm) over OM3 multimode fibre for
 * 0.5 m to 300 m; beyond that, modal dispersion spreads the pulses out until
 * the receiver cannot tell the bits apart, however much light arrives. A plan
 * that checks only the power budget calls a 1 km multimode link comfortable.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { FIBRES, THIN_MARGIN_DB, budget, lossLimitedKm, type Link, type Verdict } from './optical';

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

/** The link the question asks about: 10GBASE-SR over 1 km of OM3, a connector at each end. */
export const RULE_BREAK_LINK: Link = { fibre: 'mmf-850', km: 1, connectors: 2 };

const ANSWER_OF: Record<Verdict, string> = {
  down: 'down-loss',
  thin: 'thin',
  comfortable: 'comfortable',
};

const db = (value: number) => `${value.toFixed(1)} dB`;
const dbm = (value: number) => `${value.toFixed(1).replace('-', '−')} dBm`;
const m = (km: number) => `${Math.round(km * 1000)} m`;

export function opticalRuleBreak(): RuleBreakSpec {
  const link = RULE_BREAK_LINK;
  const fibre = FIBRES[link.fibre];
  const reachKm = fibre.reachKm ?? 0;
  const on = budget(link);
  const off = budget(link, { reach: false });
  const times = Math.round((link.km / reachKm) * 10) / 10;
  const lossKm = lossLimitedKm(link.fibre, link.connectors);
  const lossTimes = Math.round((lossKm / reachKm) * 10) / 10;
  return {
    id: 'optical-reach',
    rule: {
      en: `An optic works only over the lengths it is specified for, whatever the power budget says: IEEE 802.3 (§52.5) specifies 10GBASE-SR over OM3 multimode fibre up to ${m(reachKm)}.`,
      ja: `光モジュールは、光パワーの計算がどうであれ、規定された長さの範囲でしか動きません。IEEE 802.3（§52.5）は、OM3 マルチモードファイバ上の 10GBASE-SR を ${m(reachKm)} までと規定しています。`,
    },
    question: {
      en: `In “Change the link”, take 10GBASE-SR over multimode OM3 at ${fibre.wavelengthNm} nm: ${link.km} km, with a connector at each end. If the plan checked only the power budget and ignored the optic’s specified range, what would it say?`,
      ja: `「リンクを変えてみる」で、マルチモード OM3（${fibre.wavelengthNm} nm）の 10GBASE-SR を ${link.km} km、両端にコネクタ 1 つずつでつなぐとします。光モジュールの規定距離を無視して、光パワーの計算だけで判断したら、結果はどうなるでしょう？`,
    },
    options: [
      {
        id: 'down-loss',
        label: {
          en: `Down: ${link.km} km of multimode fibre loses too much light.`,
          ja: `上がらない。マルチモードファイバ ${link.km} km では光が弱くなりすぎる。`,
        },
      },
      {
        id: 'thin',
        label: {
          en: `Up, with under ${THIN_MARGIN_DB} dB to spare.`,
          ja: `上がるが、余裕は ${THIN_MARGIN_DB} dB 未満。`,
        },
      },
      {
        id: 'comfortable',
        label: {
          en: `Up, with ${THIN_MARGIN_DB} dB or more to spare.`,
          ja: `上がり、余裕は ${THIN_MARGIN_DB} dB 以上。`,
        },
      },
    ],
    answer: ANSWER_OF[off.verdict],
    withRule: {
      en: `With the range rule, the plan says down. The light is enough (${db(on.marginDb)} of margin), but ${link.km} km is ${times} times the ${m(reachKm)} the optic is specified for.`,
      ja: `規定距離の規則があると、リンクは上がらないと判断されます。光パワーは足りています（余裕 ${db(on.marginDb)}）が、${link.km} km はモジュールの規定 ${m(reachKm)} の ${times} 倍です。`,
    },
    withoutRule: {
      en: `Without it, the plan says up with ${db(off.marginDb)} of margin: ${dbm(off.rxDbm)} arrives and ${dbm(fibre.sensitivityDbm)} is needed. In the field, the pulses spread out over ${link.km} km of multimode fibre until the receiver cannot tell the bits apart, so the link the plan calls comfortable does not work, and more light does not fix it.`,
      ja: `規則がないと、余裕 ${db(off.marginDb)} で上がると判断されます。届くのは ${dbm(off.rxDbm)} で、必要なのは ${dbm(fibre.sensitivityDbm)} です。実際には、マルチモードファイバを ${link.km} km 進むうちに光のパルスが広がり、受信器がビットを見分けられなくなります。計画では余裕があるはずのリンクが動かず、光を強くしても直りません。`,
    },
    protects: {
      en: `The range covers what a loss budget cannot see: on multimode fibre at 10 Gb/s, dispersion, not loss, sets the limit. By loss alone, this fibre with ${link.connectors} connectors would reach ${lossKm} km, ${lossTimes} times the ${m(reachKm)} the optic is specified for.`,
      ja: `規定距離は、損失の計算では見えないものを押さえています。10 Gb/s のマルチモードファイバでは、限界を決めるのは損失ではなく分散です。損失だけで考えると、このファイバとコネクタ ${link.connectors} 個で ${lossKm} km まで届くことになり、モジュールの規定 ${m(reachKm)} の ${lossTimes} 倍です。`,
    },
  };
}
