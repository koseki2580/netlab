/**
 * The BGP policy lesson's challenges (REQ-449, REQ-450): goals reached with
 * the "change the attributes" controls (ISP-A's MED, LOCAL_PREF via R2, and
 * always-compare-med). Every `reached` and every number in `why` comes from
 * the decision process in bgpPolicy.ts.
 *
 * RFC 4271 §9.1.2.2: LOCAL_PREF first, then AS_PATH length, ORIGIN, MED, eBGP
 * over iBGP, IGP cost, BGP Identifier. MED is compared only between paths from
 * the same neighbouring AS (§9.1.2.2 c), unless the operator configures
 * comparing it across ASes (always-compare-med, a common vendor option).
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  BASE_PATHS,
  DEFAULT_LOCAL_PREF,
  decide,
  withChange,
  type Decision,
  type PathId,
  type StepId,
} from './bgpPolicy';

/** The ISP-A MED slider. */
export const MED_RANGE = { min: 0, max: 100, step: 10 } as const;

export interface BgpExplore {
  readonly ispAMed: number;
  readonly ibgpLocalPref: number;
  readonly alwaysCompareMed: boolean;
}

export const START_EXPLORE: BgpExplore = {
  ispAMed: 0,
  ibgpLocalPref: DEFAULT_LOCAL_PREF,
  alwaysCompareMed: false,
};

export function exploreDecision(state: BgpExplore): Decision {
  return decide(
    withChange(
      'ibgp',
      { localPref: state.ibgpLocalPref },
      withChange('isp-a', { med: state.ispAMed }),
    ),
    { alwaysCompareMed: state.alwaysCompareMed },
  );
}

const medOf = (id: PathId) => BASE_PATHS.find((path) => path.id === id)!.med;
const ispAWins = (state: BgpExplore) =>
  state.ibgpLocalPref === DEFAULT_LOCAL_PREF && exploreDecision(state).winner === 'isp-a';

/** The highest ISP-A MED that still makes R1 pick ISP-A, comparing MED across ASes (REQ-450): 20. */
export const HIGHEST_WINNING_MED = (() => {
  for (let med = MED_RANGE.max; med >= MED_RANGE.min; med -= MED_RANGE.step) {
    if (ispAWins({ ...START_EXPLORE, ispAMed: med, alwaysCompareMed: true })) return med;
  }
  return MED_RANGE.min;
})();

const PATH_NAME: Record<PathId, { en: string; ja: string }> = {
  'isp-a': { en: 'ISP-A', ja: 'ISP-A' },
  'isp-b': { en: 'ISP-B', ja: 'ISP-B' },
  ibgp: { en: 'the path via R2', ja: 'R2 経由の経路' },
};
const names = (ids: readonly PathId[], lang: 'en' | 'ja') =>
  ids.map((id) => PATH_NAME[id][lang]).join(lang === 'en' ? ' and ' : ' と ');

/** A Japanese subject with が, spaced after a Latin name ("ISP-A が", "R2 経由の経路が"). */
const ga = (text: string) => `${text}${/[A-Za-z0-9]$/.test(text) ? ' ' : ''}が`;

const STEP_NAME: Record<StepId, { en: string; ja: string }> = {
  weight: { en: 'weight', ja: 'weight' },
  'local-pref': { en: 'LOCAL_PREF', ja: 'LOCAL_PREF' },
  'as-path': { en: 'AS_PATH length', ja: 'AS_PATH の長さ' },
  origin: { en: 'ORIGIN', ja: 'ORIGIN' },
  med: { en: 'MED', ja: 'MED' },
  ebgp: { en: 'eBGP over iBGP', ja: 'iBGP より eBGP' },
  'igp-metric': { en: 'IGP cost', ja: 'IGP コスト' },
  'router-id': { en: 'router ID', ja: 'ルータ ID' },
};

export function bgpPolicyChallenges(state: BgpExplore): Challenge[] {
  const decision = exploreDecision(state);
  const medStep = decision.steps.find((step) => step.step === 'med');
  const removedAtMed: readonly PathId[] = medStep?.removed ?? [];
  const survivorsAtMed: readonly PathId[] = medStep?.survivors ?? [];
  const lpUntouched = state.ibgpLocalPref === DEFAULT_LOCAL_PREF;
  const higher = state.ispAMed + MED_RANGE.step;
  const nextDecision =
    higher <= MED_RANGE.max ? exploreDecision({ ...state, ispAMed: higher }) : null;
  const ispB = medOf('isp-b');
  const ibgp = medOf('ibgp');
  const step = STEP_NAME[decision.decidedBy];

  const highestIspA = ispAWins(state) && (nextDecision === null || nextDecision.winner !== 'isp-a');
  const ibgpByMed = lpUntouched && decision.winner === 'ibgp';
  const settledByEbgp = !state.alwaysCompareMed && decision.decidedBy === 'ebgp';

  return [
    {
      id: 'isp-a-highest-med',
      goal: {
        en: `Without touching LOCAL_PREF, make R1 choose ISP-A, with the highest MED on ISP-A that still wins.`,
        ja: `LOCAL_PREF には触れずに、R1 が ISP-A を選ぶようにしてください。ISP-A の MED は、勝てる範囲でできるだけ大きくします。`,
      },
      hint: {
        en: 'Which paths does R1 compare MED between by default? And when two paths tie on MED, which later step decides?',
        ja: 'R1 は初期設定では、どの経路どうしの MED を比べるでしょう。MED が同じ 2 本は、そのあとのどのステップで決まりますか。',
      },
      reached: highestIspA,
      why: {
        en: `With MED compared across ASes, ISP-A’s ${state.ispAMed} is not above R2’s ${ibgp} and below ISP-B’s ${ispB}, so ${names(removedAtMed, 'en') || 'nobody'} drops out at MED; ${names(survivorsAtMed, 'en')} remain, and R1 picks ISP-A at “${step.en}”.${nextDecision ? ` At ${higher}, ${PATH_NAME[nextDecision.winner].en} wins instead.` : ''}`,
        ja: `MED を AS をまたいで比べると、ISP-A の ${state.ispAMed} は R2 経由の ${ibgp} 以下で、ISP-B の ${ispB} より小さいので、MED で ${ga(names(removedAtMed, 'ja') || 'どれも')}外れ、${ga(names(survivorsAtMed, 'ja'))}残ります。R1 は「${step.ja}」で ISP-A を選びます。${nextDecision ? `${higher} にすると ${ga(PATH_NAME[nextDecision.winner].ja)}勝ちます。` : ''}`,
      },
      // Tolerance 0: the slider moves in steps of 10 and one step either way
      // changes the answer (30 loses to R2’s path, 10 is not the highest).
      estimate: {
        unit: { en: 'MED', ja: 'MED' },
        value: HIGHEST_WINNING_MED,
        tolerance: 0,
        question: {
          en: `First, estimate: what is the highest MED on ISP-A that still makes R1 choose ISP-A (LOCAL_PREF left at ${DEFAULT_LOCAL_PREF})? (The slider runs from ${MED_RANGE.min} to ${MED_RANGE.max} in steps of ${MED_RANGE.step}.)`,
          ja: `まず予想：LOCAL_PREF を ${DEFAULT_LOCAL_PREF} のまま、R1 が ISP-A を選ぶ ISP-A の MED の最大値はいくつ？（スライダーは ${MED_RANGE.min}〜${MED_RANGE.max}、${MED_RANGE.step} 刻み）`,
        },
        gap: {
          en: `By default ISP-B’s MED is never compared with ISP-A’s (another neighbouring AS), so ISP-A can only win with always-compare-med on. Then it must not lose to ISP-B’s ${ispB} or R2’s ${ibgp}: at ${HIGHEST_WINNING_MED} it ties R2’s path, and the tie goes on to eBGP over iBGP, which ISP-A wins. Only comparing with ISP-B, or forgetting the tie goes on, misses this.`,
          ja: `初期設定では、ISP-B の MED は ISP-A の MED と比べられません（隣の AS がちがうため）。ISP-A が勝てるのは always-compare-med を有効にしたときだけです。そのうえで ISP-B の ${ispB} にも R2 経由の ${ibgp} にも負けてはいけません。${HIGHEST_WINNING_MED} なら R2 経由と同点で、同点は次の「iBGP より eBGP」に進み、ISP-A が勝ちます。ISP-B とだけ比べたり、同点が次へ進むことを忘れたりすると外れます。`,
        },
      },
    },
    {
      id: 'ibgp-by-med',
      goal: {
        en: `Make R1 choose the path via R2 (iBGP) without raising its LOCAL_PREF above ${DEFAULT_LOCAL_PREF}.`,
        ja: `R2 経由の経路（iBGP）を R1 に選ばせてください。ただし、その LOCAL_PREF は ${DEFAULT_LOCAL_PREF} より上げません。`,
      },
      hint: {
        en: 'An eBGP path beats an iBGP path, but only at a step that comes after MED. What has to happen to both eBGP paths before then?',
        ja: 'eBGP の経路は iBGP の経路に勝ちますが、それは MED より後のステップです。その前に、2 本の eBGP 経路がどうなっている必要があるでしょう。',
      },
      reached: ibgpByMed,
      why: {
        en: `R2’s path has MED ${ibgp}, ISP-B ${ispB}, ISP-A ${state.ispAMed}. ${state.alwaysCompareMed ? 'With always-compare-med on, all three are compared' : 'MED is compared only within one neighbouring AS'}, so ${names(removedAtMed, 'en')} drop out at MED, and the iBGP path wins at “${step.en}” before eBGP over iBGP is ever reached.`,
        ja: `MED は R2 経由が ${ibgp}、ISP-B が ${ispB}、ISP-A が ${state.ispAMed} です。${state.alwaysCompareMed ? 'always-compare-med を有効にすると 3 本すべてを比べる' : 'MED は同じ隣の AS の中だけで比べる'}ので、MED で ${ga(names(removedAtMed, 'ja'))}外れ、iBGP の経路が「${step.ja}」で勝ちます。「iBGP より eBGP」まで進みません。`,
      },
    },
    {
      id: 'settled-by-ebgp',
      goal: {
        en: 'With always-compare-med off, make the choice be settled at “eBGP over iBGP”.',
        ja: 'always-compare-med は無効のまま、選択が「iBGP より eBGP」のステップで決まるようにしてください。',
      },
      hint: {
        en: 'For that step to decide, exactly one eBGP path and the iBGP path must survive MED. Which MED comparison can remove ISP-A without removing R2’s path?',
        ja: 'このステップで決まるには、MED のあとに eBGP の経路 1 本と iBGP の経路が残っている必要があります。R2 経由を残したまま ISP-A を外せるのは、どの MED の比較でしょう。',
      },
      reached: settledByEbgp,
      why: {
        en: `After MED, ${names(survivorsAtMed, 'en')} remain${removedAtMed.length ? ` (${names(removedAtMed, 'en')} removed: ISP-A ${state.ispAMed}, ISP-B ${ispB}, R2 ${ibgp})` : ''}. One is eBGP and one iBGP, so “eBGP over iBGP” picks ${PATH_NAME[decision.winner].en}.`,
        ja: `MED のあとに残るのは ${names(survivorsAtMed, 'ja')} です${removedAtMed.length ? `（${ga(names(removedAtMed, 'ja'))}外れました。ISP-A ${state.ispAMed}、ISP-B ${ispB}、R2 経由 ${ibgp}）` : ''}。eBGP と iBGP が 1 本ずつなので、「iBGP より eBGP」で ${ga(PATH_NAME[decision.winner].ja)}選ばれます。`,
      },
    },
  ];
}
