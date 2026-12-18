/**
 * The route-redistribution lesson's challenges (REQ-449): goals reached with
 * the lesson's source checkboxes (part 1) and fix tabs (part 2). Every
 * `reached` and every number in `why` comes from the model in
 * redistribution.ts.
 *
 * Administrative distance is a per-router preference between routing sources
 * (the common Cisco defaults: static 1, OSPF 110, RIP 120); metrics are only
 * compared within one protocol (RIP hops, RFC 2453 §3.6; OSPF cost, RFC 2328
 * §11). Route tags carried in OSPF AS-external LSAs (RFC 2328 §A.4.5) let a
 * border router recognise a route that came from the RIP side.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  DEFAULT_AD,
  RIP_TAG,
  SOURCES,
  chooseSource,
  simulate,
  type Fix,
  type SourceId,
} from './redistribution';

export interface RedistributionState {
  readonly present: readonly SourceId[];
  readonly fix: Fix;
  /**
   * The learner locked a prediction of this fix's outcome (R2's path and why)
   * before the tables were shown, and it was right (REQ-737).
   */
  readonly fixPredictedRight: boolean;
}

export const START_STATE: RedistributionState = {
  present: SOURCES.map((source) => source.id),
  fix: 'none',
  fixPredictedRight: false,
};

/** Where a packet from R2 to the prefix goes. */
export type PathAnswer = 'direct' | 'long' | 'loop' | 'none';

export function pathAnswerOf(path: {
  readonly loop: boolean;
  readonly reached: boolean;
  readonly hops: number;
}): PathAnswer {
  if (path.loop) return 'loop';
  if (!path.reached) return 'none';
  return path.hops === 1 ? 'direct' : 'long';
}

/** Why R2 uses the route it uses under a fix. */
export type FixReason = 'tag' | 'ad' | 'ospf-wins';

/** What a fix does, from the model: R2's path and the reason for its choice (REQ-737). */
export function fixTruth(fix: Fix): { readonly path: PathAnswer; readonly reason: FixReason } {
  const outcome = simulate(fix);
  const r2 = outcome.tables.R2;
  const ospf = r2.candidates.find((candidate) => candidate.protocol === 'ospf');
  const reason: FixReason = ospf?.filtered
    ? 'tag'
    : r2.installed?.protocol === 'rip'
      ? 'ad'
      : 'ospf-wins';
  return { path: pathAnswerOf(outcome.pathFromR2), reason };
}

const SOURCE_NAME: Record<SourceId, { en: string; ja: string }> = {
  static: { en: 'the static route', ja: 'スタティックルート' },
  'ospf-r7': { en: 'OSPF via R7', ja: 'R7 経由の OSPF' },
  'ospf-r8': { en: 'OSPF via R8', ja: 'R8 経由の OSPF' },
  'rip-r9': { en: 'RIP via R9', ja: 'R9 経由の RIP' },
};

const candidateOf = (id: SourceId) => SOURCES.find((source) => source.id === id)!.candidate;

export function redistributionChallenges(state: RedistributionState): Challenge[] {
  const chosen = chooseSource(state.present);
  const r7 = candidateOf('ospf-r7');
  const r8 = candidateOf('ospf-r8');
  const rip = candidateOf('rip-r9');
  const off = SOURCES.filter((source) => !state.present.includes(source.id)).map(
    (source) => SOURCE_NAME[source.id],
  );

  const outcome = simulate(state.fix);
  const r2 = outcome.tables.R2;
  const r2Ospf = r2.candidates.find((candidate) => candidate.protocol === 'ospf');
  const r2Installed = r2.installed;
  const brokenHops = simulate('none').pathFromR2.hops;
  const path = outcome.pathFromR2;

  const viaR7 = chosen === 'ospf-r7' && state.present.includes('rip-r9');
  const directKeepingAd =
    state.fixPredictedRight &&
    path.reached &&
    path.hops === 1 &&
    r2Ospf !== undefined &&
    r2Ospf.ad === DEFAULT_AD.ospf;

  return [
    {
      id: 'via-r7',
      goal: {
        en: `Make the router install the OSPF route via R7 (cost ${r7.metric}) while the RIP route via R9 (${rip.metric} hops) stays on.`,
        ja: `R7 経由の OSPF 経路（コスト ${r7.metric}）を経路表に入れてください。ただし R9 経由の RIP 経路（${rip.metric} ホップ）はオンのままにします。`,
      },
      hint: {
        en: 'The router first compares administrative distance between sources, and only then metrics. Which sources beat R7 on each of those, and which cannot?',
        ja: 'ルータはまず情報源どうしの AD を比べ、そのあとでメトリックを比べます。それぞれの比較で R7 に勝つ情報源はどれで、勝てないのはどれでしょう。',
      },
      reached: viaR7,
      why: {
        en: `Off: ${off.map((name) => name.en).join(', ')}. R7’s OSPF route has AD ${r7.ad}, below RIP’s ${rip.ad}, so it wins although “${rip.metric} hops” looks smaller than “cost ${r7.metric}”: metrics of different protocols are never compared. With R8 (cost ${r8.metric}, same AD ${r8.ad}) on, the lower OSPF cost would win, and the static route (AD ${candidateOf('static').ad}) beats both.`,
        ja: `オフにしたもの：${off.map((name) => name.ja).join('、')}。R7 の OSPF 経路は AD ${r7.ad} で、RIP の ${rip.ad} より小さいので勝ちます。「${rip.metric} ホップ」のほうが「コスト ${r7.metric}」より小さく見えても、プロトコルのちがうメトリックは比べません。R8（コスト ${r8.metric}、同じ AD ${r8.ad}）がオンならコストの小さい R8 が勝ち、スタティックルート（AD ${candidateOf('static').ad}）は両方に勝ちます。`,
      },
    },
    {
      id: 'direct-keeping-ad',
      goal: {
        en: `Make R2 reach the prefix straight through RA (1 hop) without changing any administrative distance.`,
        ja: 'どの AD も変えずに、R2 が RA を直接通って（1 ホップで）プレフィックスへ届くようにしてください。',
      },
      hint: {
        en: 'R2 prefers the OSPF external route because of its AD. Without touching AD, how can R2 tell that this external route is its own RIP route coming back?',
        ja: 'R2 が OSPF の外部経路を選ぶのは AD のためです。AD に触れずに、その外部経路がもとは RIP 側の経路だと R2 が見分けるにはどうすればよいでしょう。',
      },
      reached: directKeepingAd,
      why: {
        en: `R2’s OSPF route still has AD ${r2Ospf?.ad ?? '—'}, but it carries tag ${r2Ospf?.tag ?? '—'}${r2Ospf?.filtered ? ', so R2 refuses to install it' : ''}: the tag says it came from the RIP side. R2 installs its RIP route via ${r2Installed?.via ?? '—'} (${r2Installed?.metric ?? '—'} hop) instead: ${path.routers.join(' → ')}, ${path.hops} hop instead of ${brokenHops}. Tag ${RIP_TAG} also stops R1 and R2 sending the route back into RIP.`,
        ja: `R2 の OSPF 経路の AD は ${r2Ospf?.ad ?? '—'} のままですが、タグ ${r2Ospf?.tag ?? '—'} が付いている${r2Ospf?.filtered ? 'ので、R2 は経路表に入れません' : ''}。タグは「もとは RIP 側の経路」という印です。R2 は代わりに ${r2Installed?.via ?? '—'} 経由の RIP 経路（${r2Installed?.metric ?? '—'} ホップ）を入れます。${path.routers.join(' → ')}、${brokenHops} ホップではなく ${path.hops} ホップです。タグ ${RIP_TAG} は、R1 と R2 が経路を RIP へ戻すことも止めます。`,
      },
    },
  ];
}
